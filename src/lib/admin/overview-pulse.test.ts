import assert from "node:assert/strict";
import test from "node:test";

import {
  countPulse,
  distinctPulse,
  messageDirectionPulse,
  messageEnds,
  visitLeaderPulse,
  type MessageCard,
  type MessageFace,
} from "./overview-pulse.ts";

const today = "2026-11-03";

test("the visit ranking is busiest first, and the comparison is the previous top", () => {
  const pulse = visitLeaderPulse(
    [
      { profileId: "b", day: "2026-11-03", total: 2 },
      { profileId: "a", day: "2026-11-03", total: 5 },
      { profileId: "a", day: "2026-11-02", total: 1 },
      { profileId: "a", day: "2026-10-27", total: 1 },
      { profileId: "b", day: "2026-10-15", total: 9 },
    ],
    today,
  );
  assert.deepEqual(pulse.day, {
    leaders: [{ profileId: "a", visits: 5 }, { profileId: "b", visits: 2 }],
    visits: 5,
    previous: 1,
  });
  assert.deepEqual(pulse.week, {
    leaders: [{ profileId: "a", visits: 6 }, { profileId: "b", visits: 2 }],
    visits: 6,
    previous: 1,
  });
  assert.deepEqual(pulse.month, {
    leaders: [{ profileId: "b", visits: 11 }, { profileId: "a", visits: 7 }],
    visits: 11,
    previous: 0,
  });
});

test("a tie keeps both cards in visit order, and an empty span keeps the previous top", () => {
  const pulse = visitLeaderPulse(
    [
      { profileId: "b", day: "2026-11-02", total: 4 },
      { profileId: "a", day: "2026-11-02", total: 4 },
    ],
    today,
  );
  assert.deepEqual(pulse.day, { leaders: [], visits: 0, previous: 4 });
  assert.deepEqual(pulse.week.leaders, [
    { profileId: "a", visits: 4 },
    { profileId: "b", visits: 4 },
  ]);
  assert.equal(pulse.week.visits, 4);
});

test("a message names the sender and the addressee, and a repeated id counts once", () => {
  const accounts = new Map<string, MessageFace>([
    ["user", { id: "user", name: "Eugene S" }],
    ["owner", { id: "owner", name: "Юрий" }],
    ["other", { id: "other", name: "Анна" }],
  ]);
  const yuriy: MessageCard = { ownerUserId: "owner", slug: "yuriy-usatov", name: "Юрий Усатов", published: true };
  const anna: MessageCard = { ownerUserId: "other", slug: "anna", name: "Анна Тренер", published: true };
  const owned = new Map<string, MessageCard[]>([
    ["owner", [yuriy]],
    ["other", [anna]],
  ]);
  const morning = new Date("2026-11-03T08:00:00+03:00").getTime();
  const later = new Date("2026-11-03T09:00:00+03:00").getTime();
  const ends = messageEnds(
    [
      { id: 1, at: morning, senderId: "user", clientId: "user", card: yuriy },
      { id: 1, at: later, senderId: "user", clientId: "user", card: yuriy },
      { id: 2, at: later, senderId: "owner", clientId: "user", card: yuriy },
      { id: 3, at: morning, senderId: "other", clientId: "other", card: yuriy },
      { id: 4, at: morning, senderId: "owner", clientId: "owner", card: yuriy },
    ],
    accounts,
    owned,
  );
  assert.equal(ends[0]?.from.name, "Eugene S");
  assert.equal(ends[0]?.from.kind, "account");
  assert.equal(ends[0]?.to.name, "Юрий Усатов");
  assert.equal(ends[0]?.to.kind, "public");
  assert.equal(ends[2]?.from.name, "Юрий Усатов");
  assert.equal(ends[2]?.to.name, "Eugene S");
  assert.equal(ends[3]?.from.name, "Анна Тренер");
  assert.equal(ends[3]?.from.kind, "public");
  assert.equal(ends[3]?.to.name, "Юрий Усатов");
  assert.equal(ends[4]?.from.name, "Юрий");
  assert.equal(ends[4]?.from.kind, "account");
  assert.equal(ends[4]?.to.slug, "yuriy-usatov");
  const pulse = messageDirectionPulse(ends, today);
  assert.equal(pulse.day.current, 4);
  assert.deepEqual(pulse.day.items.map((item) => item.id), [2, 4, 3, 1]);
});

test("counts use the Minsk day, and a repeated publication in one span is one trainer", () => {
  const morning = new Date("2026-11-03T08:00:00+03:00").getTime();
  const again = new Date("2026-11-03T18:00:00+03:00").getTime();
  const yesterday = new Date("2026-11-02T12:00:00+03:00").getTime();
  assert.deepEqual(countPulse([morning, yesterday], today).day, { current: 1, previous: 1 });
  assert.deepEqual(
    distinctPulse(
      [
        { id: "card", at: morning },
        { id: "card", at: again },
        { id: "other", at: yesterday },
      ],
      today,
    ).day,
    { current: 1, previous: 1 },
  );
});
