import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDecision, pitchFor } from "../src/logic";

test("voice approvals: approve", () => {
  for (const s of ["Approve", "yes", "Okay go ahead", "haan kar do", "ji", "ہاں"]) assert.equal(parseDecision(s), "approve", s);
});

test("voice approvals: reject wins over approve words", () => {
  for (const s of ["Reject", "no", "no, don't approve that", "nahi", "mat karo", "نہیں"]) assert.equal(parseDecision(s), "reject", s);
});

test("voice approvals: anything else is skipped", () => {
  for (const s of ["", "what is this about?", "tell me more", "Nokia"]) assert.equal(parseDecision(s), null, s);
});

test("voice pitch is stable per agent and in range", () => {
  assert.equal(pitchFor("scout"), pitchFor("scout"));
  for (const id of ["chief", "scout", "ethical-hacker", "soc-analyst"]) {
    const p = pitchFor(id);
    assert.ok(p >= 0.8 && p <= 1.25, `${id}: ${p}`);
  }
});
