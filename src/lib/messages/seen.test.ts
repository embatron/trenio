import assert from "node:assert/strict";
import test from "node:test";

import { formatSeenAt, trainerSeenMark } from "@/lib/messages/seen";

test("a visit is written as day, month, year and minute in Minsk", () => {
  assert.equal(formatSeenAt(new Date("2026-12-07T15:32:00.000Z")), "07.12.26 18:32");
});

test("a fresh report is online, a recent one has stepped away, and an older visit names the minute", () => {
  const at = Date.parse("2026-12-07T15:32:00.000Z");
  assert.deepEqual(trainerSeenMark({ presence: "offline", lastSeenAt: at }, at + 30_000), {
    tone: "online",
    text: "онлайн",
  });
  assert.deepEqual(trainerSeenMark({ presence: "online", lastSeenAt: at }, at + 5 * 60_000), {
    tone: "away",
    text: "отошёл",
  });
  assert.deepEqual(trainerSeenMark({ presence: "online", lastSeenAt: at }, at + 2 * 60 * 60_000), {
    tone: "past",
    text: "Был(а) в сети 07.12.26 18:32",
  });
  assert.equal(trainerSeenMark({ presence: "offline", lastSeenAt: null }, at), null);
});
