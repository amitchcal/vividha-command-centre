import { z } from "zod";

/** Pull the first JSON object out of a model reply (fenced or bare) and validate it. */
export function parseJsonFrom<S extends z.ZodTypeAny>(text: string, schema: S): z.infer<S> {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  if (!candidate || !candidate.trim().startsWith("{")) throw new Error(`Model reply contained no JSON object. Reply began: ${JSON.stringify(text.slice(0, 200))}`);
  let raw: unknown;
  try {
    raw = JSON.parse(candidate);
  } catch {
    throw new Error(`Model reply contained malformed JSON. Reply began: ${JSON.stringify(text.slice(0, 200))}`);
  }
  return schema.parse(raw);
}
