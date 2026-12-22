import assert from "node:assert/strict";
import test from "node:test";

import { clubTrainerHoldExpired, clubTrainerHoldOpen, clubTrainerHoldUntil } from "./trainer-hold";

test("a club trainer hold stays open for six months", () => {
  const deleted = new Date("2026-06-22T12:00:00.000Z");
  assert.equal(clubTrainerHoldOpen(deleted, new Date("2026-12-22T11:00:00.000Z")), true);
  assert.equal(clubTrainerHoldExpired(deleted, new Date("2026-12-22T12:00:00.000Z")), true);
  assert.equal(clubTrainerHoldUntil(deleted).toISOString(), "2026-12-22T12:00:00.000Z");
  assert.equal(clubTrainerHoldOpen(null), false);
});
