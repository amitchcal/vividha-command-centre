// Subject-line rules set by the CEO (17 Dec 2026): two real headlines from the issue, joined by " · ",
// under 60 characters, plain and factual. Anything gimmicky is rejected; the hand-off then falls back
// to "AI brief this week: <date>" so a bad subject can never go out.

export const SUBJECT_MAX = 60;
export const SEP = " · ";

// Clickbait and hype the CEO does not want. Matched as whole words, case-insensitive.
const BANNED = [
  "shocking", "insane", "crazy", "mind-blowing", "mindblowing", "jaw-dropping", "unbelievable", "you won't believe",
  "game-changer", "game changer", "game-changing", "revolutionary", "revolutionises", "revolutionizes", "huge", "massive",
  "breaking", "must-read", "must read", "secret", "ultimate", "unlock", "unleash", "explodes", "slams", "destroys",
  "everything changes", "the end of", "is dead", "goes viral",
];

/** Returns the problems with a subject line; an empty list means it may be used. */
export function subjectProblems(subject: string): string[] {
  const s = subject.trim();
  const p: string[] = [];
  if (s.length > SUBJECT_MAX) p.push(`longer than ${SUBJECT_MAX} characters (${s.length})`);
  if (s.length < 15) p.push("too short to carry two headlines");
  const parts = s.split(SEP);
  if (parts.length !== 2 || parts.some((x) => x.trim().length < 5)) p.push(`must be exactly two headlines joined by "${SEP.trim()}"`);
  if (/[!?]/.test(s)) p.push("no ! or ? (questions and exclamations read as clickbait)");
  if (/\b[A-Z]{5,}\b/.test(s)) p.push("no words in capitals");
  if (/\p{Extended_Pictographic}/u.test(s)) p.push("no emoji");
  if (/\.\.\.|…/.test(s)) p.push("no trailing dots");
  const low = s.toLowerCase();
  const hit = BANNED.filter((w) => new RegExp(`(^|[^a-z])${w.replace(/[-']/g, "[-' ]?")}($|[^a-z])`).test(low));
  if (hit.length) p.push(`hype words: ${hit.join(", ")}`);
  return p;
}

/** The fixed subject used when the model's subject fails the rules. */
export function fallbackSubject(date: string): string {
  const nice = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return `AI brief this week: ${nice}`;
}
