// One week plan (US-29, W9 + W10): review the seven days, approve or reject the week, then post by hand
// from each day's posting pack and record the live link. YouTube goes first; its link fills that day's LinkedIn post.
import Link from "next/link";
import { notFound } from "next/navigation";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { cancelWeekRest, decideWeek, markPosted } from "../../actions";
import { Flash, StatusPill, Title } from "../../ui";
import DayVideo from "./DayVideo";

type Item = { id: string; channel: string; type: string; title: string | null; body: string | null; status: string; plan_day: number;
  hashtags: string[]; meta: Record<string, any>; published_url: string | null; scheduled_at: string | null; media_refs: { url?: string }[] | null };
const ORDER = ["youtube", "instagram", "facebook", "linkedin_personal"];
const NAME: Record<string, string> = { youtube: "YouTube Short", instagram: "Instagram Reel", facebook: "Facebook Reel", linkedin_personal: "LinkedIn post" };
const fmtDay = (start: string, day: number) =>
  new Date(Date.parse(`${start}T00:00:00Z`) + (day - 1) * 86400000).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function Copy({ label, text, rows = 4 }: { label: string; text: string; rows?: number }) {
  return (
    <label className="copy-block"><span className="small muted">{label}</span>
      <textarea readOnly rows={rows} defaultValue={text} /></label>
  );
}

export default async function WeekPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const brand = await currentBrand();
  const { data: plan } = await db().from("week_plans").select("*").eq("id", id).eq("brand_id", brand).maybeSingle();
  if (!plan) notFound();
  const { data: rows } = await db().from("content_items")
    .select("id,channel,type,title,body,status,plan_day,hashtags,meta,published_url,scheduled_at,media_refs").eq("week_plan_id", id).order("plan_day");
  const items = (rows ?? []) as Item[];
  // Which account each channel posts from (Channels page), shown on every item before approval (CEO, 20 Dec).
  const { data: chans } = await db().from("channels").select("platform,account_label,auto_publish,status").eq("brand_id", brand);
  const from = new Map((chans ?? []).map((c) => [c.platform as string, c as { account_label: string | null; auto_publish: boolean; status: string }]));
  const waiting = items.filter((i) => i.status === "needs_approval").length;
  const days = [...new Set(items.map((i) => i.plan_day))].sort((a, b) => a - b);

  return (
    <>
      <Title eyebrow={`Week plan · issue ${plan.issue_date}`} title="Week from" em={fmtDay(plan.start_date, 1)}
        sub={`${days.length} days · ${items.length} items · ${waiting} waiting for approval. Post the YouTube Short first each day; its link fills that day's LinkedIn post.`} />
      <Flash ok={sp.ok} err={sp.err} />
      {plan.last_error && <p className="err small">Some days could not be drafted: {plan.last_error}</p>}
      <section className="card row between">
        <div className="small">
          {plan.newsletter_item_id && <Link href={`/content/${plan.newsletter_item_id}`}>Open the newsletter issue</Link>}
          {" · "}<Link href="/week">All week plans</Link>
        </div>
        {waiting > 0 && (
          <div className="act-btns">
            <form action={decideWeek}><input type="hidden" name="id" value={id} /><input type="hidden" name="decision" value="approved" />
              <button className="btn primary">Approve whole week ({waiting})</button></form>
            <form action={decideWeek} className="act-btns"><input type="hidden" name="id" value={id} /><input type="hidden" name="decision" value="rejected" />
              <input className="reason" name="reason" placeholder="Reason for rejecting" maxLength={300} />
              <button className="btn">Reject week</button></form>
          </div>
        )}
        {waiting === 0 && items.some((i) => ["approved", "scheduled"].includes(i.status)) && (
          <form action={cancelWeekRest}><input type="hidden" name="id" value={id} />
            <button className="btn ghost" title="Marks every item not yet posted as cancelled, e.g. when a newer week plan replaces this one">Cancel the days not yet posted</button></form>
        )}
      </section>

      {days.map((day) => {
        const list = items.filter((i) => i.plan_day === day).sort((a, b) => ORDER.indexOf(a.channel) - ORDER.indexOf(b.channel));
        const yt = list.find((i) => i.channel === "youtube");
        const m = yt?.meta ?? {};
        return (
          <section className="card" key={day}>
            <div className="row between"><h2>Day {day} · {fmtDay(plan.start_date, day)}</h2><span className="small muted">{m.topic}</span></div>
            {m.angle && <p className="small">{m.angle}</p>}
            {list.some((i) => i.status === "needs_approval") && (
              <form action={decideWeek} className="act-btns"><input type="hidden" name="id" value={id} /><input type="hidden" name="day" value={day} />
                <button className="btn small-btn primary" name="decision" value="approved">Approve this day ({list.filter((i) => i.status === "needs_approval").length})</button></form>
            )}
            {yt && <DayVideo plan={id} day={day} current={(list.find((i) => i.media_refs?.[0]?.url)?.media_refs?.[0]?.url) ?? null} />}
            {yt && (
              <details open={day === days[0]}>
                <summary>Video script and scene prompts (make the video in Gemini / Flow)</summary>
                <Copy label="Hook (first 3 seconds)" text={m.hook ?? ""} rows={2} />
                <Copy label="Voice-over" text={yt.body ?? ""} rows={6} />
                {m.anchor_prompt && <Copy label={`Step 0 · style anchor image (style ${m.style ?? "A"}): make it first in Flow, save it as asset "anchor"`} text={m.anchor_prompt} rows={3} />}
                {(m.scenes ?? []).map((sc: { seconds: number; visual: string; on_screen_text: string; voiceover_line?: string }, n: number) => (
                  <Copy key={n} label={`Scene ${n + 1} · ${sc.seconds}s · on-screen text: "${sc.on_screen_text}"${sc.voiceover_line ? ` · says: "${sc.voiceover_line}"` : ""}`}
                    text={m.anchor_prompt ? sc.visual : `${sc.visual}. Vertical 9:16, no text in the image, no real people's likeness, no logos.`} rows={4} />
                ))}
                <p className="small muted">Before posting: switch on the AI label on Instagram ("Label as made with AI") and Facebook, and answer "AI use: Yes" in YouTube Studio. Music only from the YouTube Audio Library or Meta Sound Collection, or none.</p>
                {(m.source_urls ?? []).length > 0 && <p className="small muted">Sources: {(m.source_urls as string[]).map((u) => <a key={u} href={u} target="_blank">{u}</a>)}</p>}
              </details>
            )}
            <table>
              <thead><tr><th>Channel</th><th>Text to post</th><th>Status</th><th>Posted link</th></tr></thead>
              <tbody>
                {list.map((it) => (
                  <tr key={it.id}>
                    <td className="small nowrap"><Link href={`/content/${it.id}`}>{NAME[it.channel] ?? it.channel}</Link>
                      <div className="muted">Posts from: {from.get(it.channel)?.account_label ?? "not set (Channels page)"}</div>
                      <div className="muted">{from.get(it.channel)?.auto_publish ? "Posts automatically once approved" : "You post it by hand"}</div></td>
                    <td>
                      {it.channel === "youtube"
                        ? <Copy label="Title, description and hashtags" text={`${it.title}\n\n${it.meta?.description ?? ""}\n\n${(it.hashtags ?? []).join(" ")}`} rows={5} />
                        : <Copy label="Caption" text={it.body ?? ""} rows={it.channel === "linkedin_personal" ? 8 : 4} />}
                      {it.channel === "linkedin_personal" && it.body?.includes("[YouTube link]") && <p className="small muted">Mark the day's YouTube Short as posted first; its link is filled in here.</p>}
                      {it.channel === "linkedin_personal" && <p className="small muted">Fill or delete the [my experience: ...] gap. Upload the short as a native LinkedIn video or attach a still from it; never post with only a link preview card.</p>}
                    </td>
                    <td><StatusPill status={it.status} type={it.type} url={it.published_url} /></td>
                    <td className="small">
                      {it.published_url ? <a href={it.published_url} target="_blank">Open</a>
                        : ["approved", "scheduled"].includes(it.status) ? (
                          <form action={markPosted} className="act-btns">
                            <input type="hidden" name="id" value={it.id} /><input type="hidden" name="plan" value={id} />
                            <input name="url" placeholder="https:// link to the post" maxLength={500} />
                            <button className="btn small-btn">Mark as posted</button>
                          </form>
                        ) : it.status === "needs_approval" ? (
                          <div className="act-btns">
                            <form action={decideWeek}><input type="hidden" name="id" value={id} /><input type="hidden" name="item" value={it.id} />
                              <button className="btn small-btn primary" name="decision" value="approved">Approve</button></form>
                            <form action={decideWeek}><input type="hidden" name="id" value={id} /><input type="hidden" name="item" value={it.id} />
                              <button className="btn small-btn" name="decision" value="rejected">Reject</button></form>
                          </div>
                        ) : <span className="muted">–</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </>
  );
}
