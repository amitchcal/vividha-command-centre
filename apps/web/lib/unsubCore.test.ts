import { test } from "node:test";
import assert from "node:assert/strict";
import { unsubState } from "./unsubCore.ts";

test("active contact has not left", () => assert.deepEqual(unsubState({ email: "a@b.in", listIds: [4] }, 4), { left: false, reason: null }));
test("blocked contact has left", () => assert.deepEqual(unsubState({ email: "a@b.in", emailBlacklisted: true, listIds: [4] }, 4), { left: true, reason: "blocked" }));
test("unsubscribed from this list only", () => {
  assert.deepEqual(unsubState({ email: "a@b.in", listUnsubscribed: [4] }, 4), { left: true, reason: "unsubscribed" });
  assert.deepEqual(unsubState({ email: "a@b.in", listUnsubscribed: [7] }, 4), { left: false, reason: null });
});
