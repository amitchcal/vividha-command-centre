// Week plan (US-29, W8): each ranked topic becomes one day: a faceless short (YouTube, Instagram, Facebook captions)
// and, on days 1, 3 and 5, a LinkedIn post. Drafts only: everything waits for the CEO in the Command Centre.
import { z } from "zod";
import type { LLM } from "../lib/llm";
import { parseJsonFrom } from "../lib/json";
import { promptSection } from "../lib/prompts";
import type { Topic } from "./topics";

export const LINKEDIN_DAYS = [1, 3, 5];

export const DaySchema = z.object({
  hook: z.string().min(5).max(200),
  voiceover: z.string().min(150).max(900),
  scenes: z.array(z.object({ seconds: z.number().min(2).max(15), visual: z.string().min(10).max(600), on_screen_text: z.string().max(80) })).min(3).max(5),
  youtube: z.object({ title: z.string().min(5).max(100), description: z.string().min(10).max(1500), hashtags: z.array(z.string()).min(1).max(8) }),
  instagram: z.object({ caption: z.string().min(10).max(2200) }),
  facebook: z.object({ caption: z.string().min(10).max(2000) }),
  linkedin: z.object({ post: z.string().min(200).max(3000) }).nullable(),
});
export type DayDraft = z.infer<typeof DaySchema>;

export interface PlanBrand { id: string; name: string; contactEmail: string }

const LINKEDIN_RULE = `5. linkedin: a post for the personal profile of Amit Chakraborty (25 years in IT, about 15 in project and product management, banking and fintech background; now runs AI automation, consulting and training in Kolkata). 120 to 220 words, first person, humble and human, informal but professional, no stiff words, no hype, no emoji walls; short paragraphs; share what is useful about the topic, end with one honest question to the reader; put the line "[YouTube link]" where the day's video link goes; at most 2 hashtags. Do not invent personal stories; where one would fit write [my experience: ...].`;
const NO_LINKEDIN = "5. Do not write a LinkedIn post for this day; set linkedin to null.";

/** Draft one day; retries once with the validation error. */
export async function draftDay(llm: LLM, brand: PlanBrand, topic: Topic, day: number, newsletter: string): Promise<DayDraft> {
  const system = promptSection("weekplan", "day")
    .replaceAll("{{brand_name}}", brand.name).replaceAll("{{contact_email}}", brand.contactEmail)
    .replace("{{linkedin_rule}}", LINKEDIN_DAYS.includes(day) ? LINKEDIN_RULE : NO_LINKEDIN);
  const user = `<topic day="${day}">\n${JSON.stringify(topic, null, 2)}\n</topic>\n<newsletter>\n${newsletter.slice(0, 20000)}\n</newsletter>`;
  let last = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const reply = await llm.complete({ purpose: "weekplan", system, maxTokens: 3000,
      user: attempt ? `${user}\n\nYour previous answer was invalid: ${last}. Return corrected JSON only.` : user });
    try {
      const d = parseJsonFrom(reply, DaySchema);
      if (LINKEDIN_DAYS.includes(day) && !d.linkedin) throw new Error("linkedin is required on this day");
      if (!LINKEDIN_DAYS.includes(day)) d.linkedin = null;
      return d;
    } catch (e) { last = e instanceof Error ? e.message.slice(0, 400) : String(e); }
  }
  throw new Error(`Day ${day} draft invalid after retry: ${last}`);
}

/** The content_items rows for one day (written by the CLI after the newsletter hand-off). */
export function dayRows(planId: string, brand: PlanBrand, topic: Topic, day: number, d: DayDraft, publishAt: string) {
  const base = { brand_id: brand.id, week_plan_id: planId, plan_day: day, status: "needs_approval", scheduled_at: publishAt, ai_label: true };
  const shared = { topic: topic.title, angle: topic.angle, source_urls: topic.source_urls, day };
  const rows: Record<string, unknown>[] = [
    { ...base, agent_id: "AG-03", channel: "youtube", type: "short", title: d.youtube.title, body: d.voiceover,
      hashtags: d.youtube.hashtags, meta: { ...shared, hook: d.hook, scenes: d.scenes, description: d.youtube.description, contact_email: brand.contactEmail } },
    { ...base, agent_id: "AG-02", channel: "instagram", type: "reel", title: `Reel · ${topic.title}`, body: d.instagram.caption, meta: { ...shared, video_from: "youtube" } },
    { ...base, agent_id: "AG-02", channel: "facebook", type: "reel", title: `Reel · ${topic.title}`, body: d.facebook.caption, meta: { ...shared, video_from: "youtube" } },
  ];
  if (d.linkedin) rows.push({ ...base, agent_id: "AG-02", channel: "linkedin_personal", type: "post", title: `LinkedIn · ${topic.title}`,
    body: d.linkedin.post, meta: { ...shared, needs_youtube_link: true } });
  return rows;
}
