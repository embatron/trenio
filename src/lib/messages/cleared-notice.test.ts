import assert from "node:assert/strict";
import test from "node:test";

import { clearedNoticeIndex } from "@/lib/messages/cleared-notice";

const before = { createdAt: "2026-12-25T14:42:07.553Z" };
const after = { createdAt: "2026-12-25T14:43:52.862Z" };
const clearedAt = "2026-12-25T14:43:38.051Z";

test("the clear sentence sits before a message written after the other person deleted the dialog", () => {
  assert.equal(clearedNoticeIndex([before, after], clearedAt, false), 1);
});

test("with no later message the sentence stays after the history", () => {
  assert.equal(clearedNoticeIndex([before], clearedAt, false), 1);
  assert.equal(clearedNoticeIndex([], clearedAt, false), 0);
});

test("a message at the clear stamp stays above the sentence", () => {
  assert.equal(clearedNoticeIndex([{ createdAt: clearedAt }, after], clearedAt, false), 1);
});

test("the sentence waits until the page that holds the clear is loaded", () => {
  assert.equal(clearedNoticeIndex([after], clearedAt, true), -1);
  assert.equal(clearedNoticeIndex([after], clearedAt, false), 0);
});
