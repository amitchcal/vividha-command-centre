// Pure rules for the unsubscribe record (CEO, 24 Dec): decide from a Brevo contact whether it has left a list.
export type BrevoContact = { email: string; emailBlacklisted?: boolean; listUnsubscribed?: number[] | null; listIds?: number[]; modifiedAt?: string; attributes?: Record<string, unknown> };
export type UnsubState = { left: boolean; reason: "unsubscribed" | "blocked" | null };

export function unsubState(c: BrevoContact, listId: number): UnsubState {
  if (c.emailBlacklisted) return { left: true, reason: "blocked" };
  if ((c.listUnsubscribed ?? []).includes(listId)) return { left: true, reason: "unsubscribed" };
  return { left: false, reason: null };
}
