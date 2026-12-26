import assert from "node:assert/strict";
import test from "node:test";

import { messageEditable, messagePersonMatches, messageSearchPattern, pickPairThread } from "@/lib/messages/pair";

test("an empty card does not hide the thread these accounts already share", () => {
  const picked = pickPairThread(
    [
      { id: "other", trainerProfileId: "other-card", messages: 4, activityAt: 1 },
      { id: "clicked", trainerProfileId: "clicked-card", messages: 0, activityAt: 2 },
    ],
    "clicked-card",
  );
  assert.deepEqual(picked, { keepId: "other", dropIds: ["clicked"] });
});

test("the busier thread of the pair is kept even when the clicked card already has messages", () => {
  const picked = pickPairThread(
    [
      { id: "other", trainerProfileId: "other-card", messages: 4, activityAt: 1 },
      { id: "clicked", trainerProfileId: "clicked-card", messages: 1, activityAt: 2 },
    ],
    "clicked-card",
  );
  assert.equal(picked?.keepId, "other");
  assert.deepEqual(picked?.dropIds, []);
});

test("an empty open of this card does not hide the portal welcome", () => {
  const picked = pickPairThread(
    [
      { id: "card", trainerProfileId: "profile", messages: 0, activityAt: 3 },
      { id: "welcome", trainerProfileId: null, messages: 1, activityAt: 1 },
    ],
    "profile",
  );
  assert.deepEqual(picked, { keepId: "welcome", dropIds: ["card"] });
});

test("an existing welcome wins over the empty card thread of the same two people", () => {
  const picked = pickPairThread(
    [
      { id: "card", trainerProfileId: "profile", messages: 0, activityAt: 200 },
      { id: "welcome", trainerProfileId: null, messages: 1, activityAt: 100 },
    ],
    "profile",
  );
  assert.deepEqual(picked, { keepId: "welcome", dropIds: ["card"] });
});

test("an open thread of the pair wins over a closed one", () => {
  const picked = pickPairThread(
    [
      { id: "closed", trainerProfileId: "profile", messages: 8, activityAt: 9, status: "closed" },
      { id: "open", trainerProfileId: "club", messages: 1, activityAt: 2, status: "open" },
    ],
    "club",
  );
  assert.equal(picked?.keepId, "open");
  assert.deepEqual(picked?.dropIds, []);
});

test("a sole empty thread is kept", () => {
  const picked = pickPairThread(
    [{ id: "card", trainerProfileId: "profile", messages: 0, activityAt: 1 }],
    "profile",
  );
  assert.equal(picked?.keepId, "card");
  assert.deepEqual(picked?.dropIds, []);
});

test("a message with history is not dropped when another thread is kept", () => {
  const picked = pickPairThread(
    [
      { id: "older", trainerProfileId: "profile", messages: 2, activityAt: 1 },
      { id: "newer", trainerProfileId: null, messages: 4, activityAt: 9 },
    ],
    "profile",
  );
  assert.equal(picked?.keepId, "newer");
  assert.deepEqual(picked?.dropIds, []);
});

test("edit stays open for 15 minutes and then closes", () => {
  const created = "2026-11-11T12:00:00.000Z";
  const start = new Date(created).getTime();
  assert.equal(messageEditable(created, true, false, start + 14 * 60 * 1000), true);
  assert.equal(messageEditable(created, true, false, start + 16 * 60 * 1000), false);
  assert.equal(messageEditable(created, false, false, start + 1000), false);
  assert.equal(messageEditable(created, true, true, start + 1000), false);
});

test("search waits for two characters and escapes like wildcards", () => {
  assert.equal(messageSearchPattern(" a "), null);
  assert.equal(messageSearchPattern("ви"), "%ви%");
  assert.equal(messageSearchPattern("100%"), "%100\\%%");
});

test("a name still matches after a layout swap, a lookalike, a missing space, or a typo", () => {
  const katya = ["Катя", "Лисина"];
  assert.equal(messagePersonMatches("к", katya), false);
  assert.equal(messagePersonMatches("катя", katya), true);
  assert.equal(messagePersonMatches("лисина", katya), true);
  assert.equal(messagePersonMatches("катя лисина", katya), true);
  assert.equal(messagePersonMatches("катялисина", katya), true);
  assert.equal(messagePersonMatches("rfnz", katya), true);
  assert.equal(messagePersonMatches("кати", katya), true);
  assert.equal(messagePersonMatches("актя", katya), true);
  assert.equal(messagePersonMatches("лиcина", katya), true);
  assert.equal(messagePersonMatches("лисиан", katya), true);
  assert.equal(messagePersonMatches("ольга", katya), false);
  assert.equal(messagePersonMatches("морозз", ["Павел", "Мороз"]), true);
  assert.equal(messagePersonMatches("алена", ["Алёна", "Соболь"]), true);
});
