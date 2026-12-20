// Offline checks for the AITuber script builder and day parsing.
import assert from "node:assert/strict";
import { buildScript, totalSeconds } from "../src/script.js";
import { parseDays } from "../src/make.js";

const scenes = [
  { seconds: 5, description: "A glass jar of amber marbles on a desk..", voiceover_line: "OpenAI says agents now produce 76% of output." },
  { seconds: 7, description: "Hands place a [report] folder.", voiceover_line: "In a report dated 15 December." },
];
const s = buildScript(scenes);
assert.match(s, /^\[A glass jar of amber marbles on a desk\. Style: .*\] OpenAI says/);
assert.ok(!s.includes("[report]"), "inner brackets removed");
assert.equal(s.split("\n\n").length, 2);
assert.equal(totalSeconds(scenes), 12);
assert.deepEqual(parseDays("1-3,6"), [1, 2, 3, 6]);
assert.deepEqual(parseDays("2"), [2]);
assert.deepEqual(parseDays("0,8,1-7"), [1, 2, 3, 4, 5, 6, 7]);
console.log("5 checks passed.");
