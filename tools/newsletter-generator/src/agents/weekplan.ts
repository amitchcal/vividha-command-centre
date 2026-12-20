// Week plan (US-29, W8): each ranked topic becomes one day: a faceless short (YouTube, Instagram, Facebook captions)
// and, on days 1, 3 and 5, a LinkedIn post. Drafts only: everything waits for the CEO in the Command Centre.
// Rules come from Duet's W1 (platform reference sheet), W2 (style guide) and W3 (Flow prompt kit), 17 Dec 2026,
// after the CEO's humanize review.
import { z } from "zod";
import type { LLM } from "../lib/llm";
import { parseJsonFrom } from "../lib/json";
import { promptSection } from "../lib/prompts";
import type { Topic } from "./topics";

export const LINKEDIN_DAYS = [1, 3, 5];
/** Posting time for every day (W1: 7 to 9 PM IST for an Indian audience; revisit with own analytics after 4 to 6 weeks). */
export const POST_TIME_IST = "13:45:00"; // CEO 20 Dec: just after the YouTube daily quota reset (~13:30 IST)

// W2 section 1: hook patterns, each at most twice in 7 videos. Suggested per day so the week rotates.
export const HOOKS = {
  date: "The date that reaches you: lead with a real date and what changes for the viewer on it",
  surprise: "The concrete surprise: one specific, checkable detail that sounds unusual",
  question: "The plain question: a yes-or-no question the viewer answers for themselves",
  if_you: "The \"if you\" line: name the role or task first, so the right viewer stays",
  correction: "The calm correction: take a worrying headline and say what it does and does not mean",
} as const;
type HookKey = keyof typeof HOOKS;
export const HOOK_PLAN: HookKey[] = ["surprise", "if_you", "date", "question", "correction", "surprise", "if_you"];

// W2 section 5: one call to action per video, rotated 3 newsletter / 2 follow / 2 comment.
export const CTAS = {
  newsletter: "Point to the weekly newsletter, e.g. \"The full story is in this week's AI brief. Link in our profile.\"",
  follow: "Invite a follow, e.g. \"Follow for a short AI update for managers every day.\"",
  comment: "Ask one honest question to answer in the comments, tied to the story.",
} as const;
type CtaKey = keyof typeof CTAS;
export const CTA_PLAN: CtaKey[] = ["newsletter", "follow", "comment", "newsletter", "follow", "comment", "newsletter"];

// W3 section 3: house visual styles. The sentence is pasted unchanged into every scene prompt.
export const STYLES = {
  A: "Soft 3D clay-like illustration with rounded shapes, matte surfaces and gentle shadows, a miniature tidy office world seen in close-up, smooth slow motion, calm and friendly.",
  B: "Clean flat isometric illustration with simple geometric objects, thin outlines, subtle gradients and a plain light background, elements sliding and connecting smoothly like an animated explainer diagram.",
  C: "Layered paper cut-out style with soft textured card, visible depth between layers and gentle parallax, objects moving like a handmade stop-motion scene in warm daylight.",
} as const;
const PALETTE = "deep navy, teal and warm white";
const LIGHT = { A: "soft morning window light from the left", B: "even, shadowless studio light", C: "soft morning window light from the left" } as const;

/** Phrases the CEO does not want anywhere (hype, stock AI phrasing, "here is what..." framing). */
export const BANNED = [
  "revolutionary", "game-changer", "game changer", "mind-blowing", "insane", "changes everything", "supercharge", "unlock",
  "10x", "delve", "landscape", "fast-paced world", "seamless", "robust", "leverage", "here is what", "here's what",
  "you need to know", "smash", "act now", "before it's too late", "your job is gone",
];

const Scene = z.object({
  seconds: z.number().min(3).max(15),
  voiceover_line: z.string().min(3).max(400),
  on_screen_text: z.string().min(2).max(60),
  description: z.string().min(10).max(300),   // one subject doing one visible action
  setting: z.string().min(3).max(200),
  camera_move: z.string().min(3).max(80),
  mood: z.string().min(2).max(40),
});

export const DaySchema = z.object({
  hook: z.string().min(5).max(120),
  hook_pattern: z.enum(Object.keys(HOOKS) as [HookKey, ...HookKey[]]),
  voiceover: z.string().min(300).max(900),
  style: z.enum(["A", "B", "C"]),
  recurring_element: z.string().min(5).max(150),
  scenes: z.array(Scene).min(4).max(6),
  youtube: z.object({ title: z.string().min(5).max(100), description: z.string().min(10).max(1500), hashtags: z.array(z.string()).min(2).max(3) }),
  instagram: z.object({ caption: z.string().min(10).max(2200) }),
  facebook: z.object({ caption: z.string().min(10).max(2000) }),
  // The model sometimes returns the post as a plain string (first live run, 19 Dec): accept both shapes.
  linkedin: z.preprocess((v) => (typeof v === "string" ? { post: v } : v), z.object({ post: z.string().min(200).max(3000) }).nullable()),
});
export type DayDraft = z.infer<typeof DaySchema> & { cta: CtaKey; anchor_prompt: string; scenes: (z.infer<typeof Scene> & { visual: string })[] };

export interface PlanBrand { id: string; name: string; contactEmail: string }

// W4 (Duet's LinkedIn style guide, 17 Dec 2026), after the CEO's humanize review.
const LINKEDIN_RULE = `5. linkedin: a post for the personal profile of Amit Chakraborty (25 years in IT, about 15 in project and product management, banking and fintech background; now runs AI automation, consulting and training in Kolkata). One practitioner talking to another, not a news anchor or a coach. First person, humble ("I noticed", "I may be wrong here"), Indian English (organise, programme; INR with lakh or crore for Indian money).
   Structure, in this order, with a blank line between paragraphs of 1 to 3 sentences:
   a) opening line: one concrete fact from the news, under 15 words, that makes sense on its own; not a question, not "Big news";
   b) what happened: 2 or 3 short sentences, naming the source in the sentence ("Google said on its Workspace blog on 9 December..."); a company's claim is its claim ("Meta says"); a price or date not officially confirmed is "reported";
   c) what I noticed: why it matters for people at work, tied where it fits to Amit's background (projects, banking, training, automation); put at most one "[my experience: ...]" gap here, describing what kind of example would fit; never invent a story, client or number about Amit;
   d) one practical takeaway the reader can act on, stated plainly, not as a slogan; one honest doubt or counter-view where it fits;
   e) one line with the video, e.g. "I explain this in about a minute here: [YouTube link]" (keep the text [YouTube link] exactly);
   f) one genuine question people can answer from their own work;
   g) a line "Source: <name>, <date>: <url>" for each source used;
   h) 0 to 3 hashtags specific to the topic, on the last line.
   Length 120 to 220 words before the source line (up to about 300 only when the topic needs it). Sentence lengths must vary. No bold, headings, bullet lists, thread numbering or emoji. Never: delve, tapestry, landscape, realm, unlock, unleash, elevate, empower, harness, leverage, seamless, robust, cutting-edge, game-changer, paradigm shift, revolutionise, "let's dive in", "here's the thing", "ever wondered", "imagine a world", "it's important to note", "at the end of the day", "in conclusion", "most people get this wrong", "here are", "agree?", "tag someone", "comment yes", "DM me", "It's not X, it's Y" contrasts, tidy groups of three, a rhetorical question followed by a short punchline, a closing moral line, more than one dash.
   Tone example (do not copy facts): "Google now lets a team give its AI helper a work account of its own." ... "The account part is what caught my attention. [my experience: an access or audit-trail issue from a banking project] An AI helper with its own login is easier to track than one working quietly inside someone's personal account." ... "It is a much easier talk to have before the first mini goes live."`;
const NO_LINKEDIN = "5. Do not write a LinkedIn post for this day; set linkedin to null.";

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const tags = (s: string) => (s.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;

/** Rule checks zod cannot express; returns problems (empty = fine). */
export function dayProblems(d: z.infer<typeof DaySchema>, day: number): string[] {
  const p: string[] = [];
  const w = words(d.voiceover);
  if (w < 80 || w > 115) p.push(`voiceover must be 85 to 110 words (hard cap 115); it has ${w}`);
  const hw = words(d.hook);
  if (hw < 6 || hw > 12) p.push(`hook must be 7 to 11 words; it has ${hw}`);
  const secs = d.scenes.reduce((a, s) => a + s.seconds, 0);
  if (secs < 28 || secs > 50) p.push(`scenes must add up to 30 to 45 seconds; they add up to ${secs}`);
  for (const [i, s] of d.scenes.entries()) if (words(s.on_screen_text) > 8) p.push(`scene ${i + 1} on_screen_text must be at most 6 words`);
  if (!d.youtube.hashtags.some((h) => h.toLowerCase() === "#shorts")) p.push("youtube hashtags must include #Shorts");
  if (tags(d.instagram.caption) > 5) p.push("instagram caption may have at most 5 hashtags");
  const fb = tags(d.facebook.caption);
  if (fb < 1 || fb > 3) p.push("facebook caption needs 1 to 3 hashtags");
  if (!/link in bio/i.test(d.instagram.caption)) p.push('instagram caption must say "Link in bio."');
  if (!/on our (facebook )?page/i.test(d.facebook.caption)) p.push('facebook caption must say the link is on our Page');
  if (/\b(this week(?!'s AI brief)|yesterday|today|tomorrow)\b/i.test(d.voiceover)) p.push("voiceover must say dates (\"9 December\"), not this week / yesterday / today");
  if (/https?:\/\/|www\./i.test(d.voiceover + d.scenes.map((s) => s.on_screen_text).join(" "))) p.push("no web addresses in the voiceover or on-screen text");
  const all = [d.hook, d.voiceover, d.youtube.title, d.youtube.description, d.instagram.caption, d.facebook.caption, d.linkedin?.post ?? ""].join(" ").toLowerCase();
  const hit = BANNED.filter((b) => all.includes(b));
  if (hit.length) p.push(`banned phrases: ${hit.join(", ")}`);
  if (LINKEDIN_DAYS.includes(day) && !d.linkedin) p.push("linkedin is required on this day");
  if (d.linkedin) p.push(...linkedinProblems(d.linkedin.post));
  return p;
}

const LI_BANNED = ["tapestry", "realm", "unleash", "elevate", "empower", "harness", "cutting-edge", "paradigm shift", "revolutionise",
  "let's dive in", "here's the thing", "ever wondered", "imagine a world", "it's important to note", "at the end of the day", "in conclusion",
  "most people get this wrong", "agree?", "tag someone", "comment yes", "dm me", "read till the end"];

/** W4 checks for the LinkedIn post. */
export function linkedinProblems(post: string): string[] {
  const p: string[] = [];
  const body = post.split(/\n\s*Sources?:/i)[0];
  const w = words(body.replace(/#[\p{L}\p{N}_]+/gu, "").replace("[YouTube link]", ""));
  if (w < 110 || w > 310) p.push(`linkedin post must be 120 to 220 words (up to about 300); it has ${w}`);
  if (!post.includes("[YouTube link]")) p.push('linkedin post must contain "[YouTube link]"');
  if (!/\bSources?:/i.test(post)) p.push('linkedin post must end with a "Source:" line');
  if (tags(post) > 3) p.push("linkedin post may have at most 3 hashtags");
  const first = post.trim().split("\n")[0];
  if (words(first) > 15) p.push("linkedin opening line must be under 15 words");
  if (first.trim().endsWith("?")) p.push("linkedin opening line must not be a question");
  if ((post.match(/\[my experience:/gi) ?? []).length > 1) p.push("at most one [my experience: ...] gap");
  if (/\*\*|^#{1,3} |^\s*[-•*] |^\s*\d+\//m.test(post)) p.push("no bold, headings, bullet lists or thread numbering");
  if (/\p{Extended_Pictographic}/u.test(post)) p.push("no emoji");
  if ((post.match(/[—–]| - /g) ?? []).length > 1) p.push("at most one dash");
  const low = post.toLowerCase();
  const hit = LI_BANNED.filter((b) => low.includes(b));
  if (hit.length) p.push(`linkedin banned phrases: ${hit.join(", ")}`);
  return p;
}

/** W3 section 2A: one Flow scene prompt, with the style, palette and lighting pasted unchanged. */
export function flowPrompt(d: z.infer<typeof DaySchema>, s: z.infer<typeof Scene>, n: number): string {
  return [
    `Scene ${n} of ${d.scenes.length}, ${Math.min(8, Math.max(6, Math.round(s.seconds)))} seconds, vertical 9:16.`,
    `${s.description}. Setting: ${s.setting}. Recurring element: @anchor (${d.recurring_element}).`,
    `Camera: ${s.camera_move}. Lighting: ${LIGHT[d.style]}. Style: ${STYLES[d.style]} Palette: ${PALETTE}. Mood: ${s.mood}.`,
    "Subject centred with clear space above and below. Screens show soft abstract shapes and colour blocks.",
    "No text, no letters, no numbers, no logos, no brand marks, no faces, no real people. Silent, no speech, no music.",
  ].join(" ");
}

/** W3 section 4: the style anchor image made first and reused as @anchor in every scene. */
export function anchorPrompt(d: z.infer<typeof DaySchema>): string {
  return `Style anchor image, vertical 9:16: ${d.recurring_element}, standing on a plain desk, centred, full view. Style: ${STYLES[d.style]} Palette: ${PALETTE}. Lighting: ${LIGHT[d.style]}. No text, no logos, no faces, no real people. Save as asset "anchor".`;
}

// Fixed lines every YouTube description ends with (W1/W2: AI disclosure, newsletter pointer, contact).
// EduGem is one channel for all brands (CEO, 20 Dec): free newsletter link, websites, contact; no phone number.
const ytFooter = (email: string) => [
  "Made with AI-generated visuals and an AI voice.",
  "Free weekly AI newsletter: https://vividha-command-centre.vercel.app/subscribe",
  "More from us: vividhaenterprise.com · accelpro.academy · accelsmith.com",
  `Contact: ${email}`,
].join("\n");

/** Draft one day; retries once with the validation problems. */
export async function draftDay(llm: LLM, brand: PlanBrand, topic: Topic, day: number, newsletter: string): Promise<DayDraft> {
  const hook = HOOK_PLAN[(day - 1) % HOOK_PLAN.length];
  const cta = CTA_PLAN[(day - 1) % CTA_PLAN.length];
  const system = promptSection("weekplan", "day")
    .replaceAll("{{brand_name}}", brand.name).replaceAll("{{contact_email}}", brand.contactEmail)
    .replace("{{hook_pattern}}", `${hook}: ${HOOKS[hook]}`)
    .replace("{{cta}}", CTAS[cta])
    .replace("{{linkedin_rule}}", LINKEDIN_DAYS.includes(day) ? LINKEDIN_RULE : NO_LINKEDIN);
  const user = `<topic day="${day}">\n${JSON.stringify(topic, null, 2)}\n</topic>\n<newsletter>\n${newsletter.slice(0, 20000)}\n</newsletter>`;
  let last = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const reply = await llm.complete({ purpose: "weekplan", system, maxTokens: 10000,
      user: attempt ? `${user}\n\nYour previous answer broke these rules: ${last}. Return corrected JSON only.` : user });
    try {
      const d = parseJsonFrom(reply, DaySchema);
      const problems = dayProblems(d, day);
      if (problems.length) throw new Error(problems.join("; "));
      if (!LINKEDIN_DAYS.includes(day)) d.linkedin = null;
      // The footer is added here, not by the model, so the AI disclosure and contact line are always exact.
      const desc = d.youtube.description.replace(/\n*Made with AI[\s\S]*$/i, "").replace(/\n*Contact:[^\n]*\s*$/i, "").trim();
      d.youtube.description = `${desc}\n\n${ytFooter(brand.contactEmail)}`;
      const scenes = d.scenes.map((s, i) => ({ ...s, visual: flowPrompt(d, s, i + 1) }));
      return { ...d, scenes, cta, anchor_prompt: anchorPrompt(d) };
    } catch (e) { last = e instanceof Error ? e.message.slice(0, 600) : String(e); }
  }
  throw new Error(`Day ${day} draft invalid after 3 tries: ${last}`);
}

/** The content_items rows for one day (written by the CLI after the newsletter hand-off). */
export function dayRows(planId: string, brand: PlanBrand, topic: Topic, day: number, d: DayDraft, publishAt: string) {
  const base = { brand_id: brand.id, week_plan_id: planId, plan_day: day, status: "needs_approval", scheduled_at: publishAt, ai_label: true, hashtags: [] as string[] };
  const shared = { topic: topic.title, angle: topic.angle, source_urls: topic.source_urls, day };
  const rows: Record<string, unknown>[] = [
    { ...base, agent_id: "AG-03", channel: "youtube", type: "short", title: d.youtube.title, body: d.voiceover,
      hashtags: d.youtube.hashtags,
      meta: { ...shared, hook: d.hook, hook_pattern: d.hook_pattern, cta: d.cta, style: d.style, anchor_prompt: d.anchor_prompt,
        scenes: d.scenes, description: d.youtube.description, contact_email: brand.contactEmail } },
    { ...base, agent_id: "AG-02", channel: "instagram", type: "reel", title: `Reel · ${topic.title}`, body: d.instagram.caption, meta: { ...shared, video_from: "youtube" } },
    { ...base, agent_id: "AG-02", channel: "facebook", type: "reel", title: `Reel · ${topic.title}`, body: d.facebook.caption, meta: { ...shared, video_from: "youtube" } },
  ];
  if (d.linkedin) rows.push({ ...base, agent_id: "AG-02", channel: "linkedin_personal", type: "post", title: `LinkedIn · ${topic.title}`,
    body: d.linkedin.post, meta: { ...shared, needs_youtube_link: true } });
  return rows;
}
