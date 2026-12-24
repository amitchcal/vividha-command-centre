import { test } from "node:test";
import assert from "node:assert/strict";
import { digestKey, digestSummary, digestTemplate, shouldSend } from "./waDigestCore.ts";
import { waCfg } from "./whatsapp.ts";

const rows = [
  { id: "a", division: "Marketing", kind: "approval" }, { id: "b", division: "Marketing", kind: "approval" },
  { id: "c", division: "Sales", kind: "sales" }, { id: "d", division: "Marketing", kind: "failed" },
];

test("digest summary counts by division and lists failed posts last", () => {
  assert.equal(digestSummary(rows), "2 Marketing, 1 Sales, 1 failed post");
  assert.equal(digestSummary([]), "nothing");
});

test("a digest is sent only for a new set of items, and at most every 2 hours", () => {
  const now = Date.parse("2026-12-24T10:00:00Z");
  assert.equal(shouldSend([], null, now).send, false);
  assert.equal(shouldSend(rows, null, now).send, true);
  assert.equal(shouldSend(rows, { code: digestKey(rows), created_at: "2026-12-24T01:00:00Z" }, now).send, false);
  const changed = [...rows, { id: "e", division: "Sales", kind: "sales" }];
  assert.equal(shouldSend(changed, { code: digestKey(rows), created_at: "2026-12-24T09:00:00Z" }, now).send, false);
  assert.equal(shouldSend(changed, { code: digestKey(rows), created_at: "2026-12-24T07:30:00Z" }, now).send, true);
  assert.equal(digestKey([...rows].reverse()), digestKey(rows));
});

test("digest template carries the approval count, the summary and the Pending link", () => {
  const t = digestTemplate(waCfg({} as NodeJS.ProcessEnv), rows);
  assert.equal(t.template.name, "approvals_waiting");
  assert.deepEqual(t.template.components[0].parameters.map((p) => (p as { text: string }).text), ["3", "2 Marketing, 1 Sales, 1 failed post"]);
  assert.equal((t.template.components[1].parameters[0] as { text: string }).text, "pending");
});
