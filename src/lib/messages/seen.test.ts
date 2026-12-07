import assert from "node:assert/strict";
import test from "node:test";

import { formatSeenAt, trainerSeenMark } from "@/lib/messages/seen";

test("a visit is written as day, month, year and minute in Minsk", () => {
  assert.equal(formatSeenAt(new Date("2026-12-07T15:32:00.000Z")), "07.12.26 18:32");
});

test("online is green words plus the time, away is the yellow word, offline is only the time", () => {
  const at = Date.parse("2026-12-07T15:32:00.000Z");
  assert.deepEqual(trainerSeenMark({ presence: "online", lastSeenAt: at }), { state: "онлайн", at: "07.12.26 18:32" });
  assert.deepEqual(trainerSeenMark({ presence: "away", lastSeenAt: at }), { state: "отошёл", at: "07.12.26 18:32" });
  assert.deepEqual(trainerSeenMark({ presence: "offline", lastSeenAt: at }), { state: null, at: "07.12.26 18:32" });
  assert.equal(trainerSeenMark({ presence: "offline", lastSeenAt: null }), null);
});
