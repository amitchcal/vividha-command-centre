// Channel set-up per brand: account IDs, n8n credential, status, daily limit, auto-publish (US-05, US-10).
import { gate } from "@/lib/gate";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { saveChannel } from "../actions";
import { Flash, Title, ist } from "../ui";

const PLATFORMS = ["facebook", "instagram", "youtube", "linkedin", "linkedin_personal", "email", "telegram"];
const AUTO = ["facebook", "instagram", "youtube", "linkedin_personal"]; // channels the Phase 3 publisher can post to
const STATUSES =["not_connected", "pending_approval", "limited", "connected", "error", "disabled"];

// What goes in "Account ID" for each platform, and where to find it.
const HELP: Record<string, string> = {
  facebook: "Facebook Page ID (numbers). Page › About › Page transparency, or Graph API Explorer: me/accounts.",
  instagram: "Instagram professional account ID (numbers, starts 1784…). Graph API Explorer: <page-id>?fields=instagram_business_account.",
  youtube: "Channel ID, starts with UC, 24 characters. YouTube Studio › Settings › Channel › Advanced settings.",
  linkedin: "Organization URN, e.g. urn:li:organization:12345678 (company page admin URL has the number).",
  linkedin_personal: "Person URN from the Share on LinkedIn app (filled by the workflow on first connect).",
  email: "Sender address on the unit's domain, verified in Brevo, e.g. hello@accelpro.academy.",
  telegram: "CEO chat ID (numbers). Message the bot, then read it from getUpdates.",
};

const DEFAULT_CRED: Record<string, string> = {
  facebook: "AccelPro · Meta", instagram: "AccelPro · Meta", youtube: "AccelPro · YouTube",
  linkedin: "AccelPro · LinkedIn", linkedin_personal: "AccelPro · LinkedIn personal", email: "Core · Brevo", telegram: "Core · Telegram",
};

export default async function ChannelsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const off = await gate("channels");
  if (off) return off;
  const sp = await searchParams;
  const brand = await currentBrand();
  const { data, error } = await db().from("channels").select("*").eq("brand_id", brand);
  const rows = data ?? [];
  return (
    <>
      <Title eyebrow="Channels" title="Channel" em="set-up" sub="Set each channel to Connected only after a real test post works. Uploads use these values; nothing here is a secret." />
      <p className="muted small">Automatic posting runs at 7:32 and 8:02 PM IST and posts only items you approved. It stays off until a channel's Auto-publish is ticked and the GitHub variable PUBLISH_ENABLED is true. Results are on the Health page.</p>
      <Flash ok={sp.ok} err={sp.err} />
      {error && <p className="err">{error.message}</p>}
      <div className="chan-grid">
        {PLATFORMS.map((p) => {
          const c = rows.find((r) => r.platform === p);
          return (
            <form key={p} action={saveChannel} className="card form">
              <input type="hidden" name="platform" value={p} />
              <div className="row between"><h2>{p.replace("_", " ")}</h2><span><span className={`dot s-${c?.status ?? "off"}`} />{(c?.status ?? "not set up").replace(/_/g, " ")}</span></div>
              <label>Posts from (shown on each week item)<input name="account_label" defaultValue={c?.account_label ?? ""} placeholder="e.g. YouTube EduGem (@edugemyt)" maxLength={120} /></label>
              <label>Account ID<input name="account_ref" defaultValue={c?.account_ref ?? ""} /></label>
              <p className="muted small">{HELP[p]}</p>
              <label>n8n credential name<input name="credential_name" defaultValue={c?.credential_name ?? DEFAULT_CRED[p]} /></label>
              <div className="form-grid two">
                <label>Status
                  <select name="status" defaultValue={c?.status ?? "not_connected"}>{STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}</select>
                </label>
                <label>Daily limit<input name="daily_limit" type="number" min={0} max={100} defaultValue={c?.daily_limit ?? ""} /></label>
              </div>
              {AUTO.includes(p) && (
                <>
                  <label>Composio connection ID<input name="composio_account_id" defaultValue={c?.composio_account_id ?? ""} placeholder="ca_…" /></label>
                  <p className="muted small">From Composio › Connected accounts, after you sign in to {p.replace("_", " ")} there. Not a secret.</p>
                  <label className="check"><input type="checkbox" name="auto_publish" defaultChecked={!!c?.auto_publish} /> Auto-publish approved posts at their planned time (needs status Connected; plan: switch on only after ~2 months of manual posting)</label>
                </>
              )}
              <label>Note<input name="quota_note" defaultValue={c?.quota_note ?? ""} /></label>
              {c?.last_error && <p className="err small">Last error: {c.last_error}</p>}
              <div className="row between"><span className="muted small">Updated {ist(c?.updated_at)}</span><button className="btn primary">Save</button></div>
            </form>
          );
        })}
      </div>
    </>
  );
}
