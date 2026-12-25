import assert from "node:assert/strict";
import test from "node:test";

import {
  answerSession,
  formatSlotLabel,
  nextDayNoticeDelayMs,
  normalizeSlots,
  openSession,
  formatWeekLabel,
  groupBookDraft,
  normalizeWeekStarts,
  openWeekSession,
  sessionCard,
  sessionConfirmHtml,
  weekConfirmLines,
} from "./sessions";

const NOW = Date.parse("2026-12-14T12:00:00.000Z");

test("a slot is written in Minsk and the letter waits until the next morning", () => {
  assert.equal(formatSlotLabel("2026-12-16T15:00:00.000Z"), "16 декабря, ср, 18:00");
  assert.equal(nextDayNoticeDelayMs(NOW), Date.parse("2026-12-15T06:00:00.000Z") - NOW);
});

test("slots stay on a quarter hour, inside this month and the next, and in the future", () => {
  const ok = normalizeSlots(["2026-12-16T15:00:00.000Z"], NOW);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.deepEqual(ok.value, ["2026-12-16T15:00:00.000Z"]);
  assert.equal(normalizeSlots(["2026-12-16T15:00:00.000Z", "2026-12-14T15:30:00.000Z"], NOW).ok, false);
  assert.equal(normalizeSlots(["2026-12-16T03:00:00.000Z"], NOW).ok, false);
  assert.equal(normalizeSlots(["2026-12-16T15:15:00.000Z"], NOW).ok, true);
  assert.equal(normalizeSlots(["2026-12-16T15:10:00.000Z"], NOW).ok, false);
  assert.equal(normalizeSlots(["2026-12-14T08:00:00.000Z"], NOW).ok, false);
  assert.equal(normalizeSlots(["2026-12-29T15:00:00.000Z"], NOW).ok, true);
  assert.equal(normalizeSlots(["2027-01-31T15:00:00.000Z"], NOW).ok, true);
  assert.equal(normalizeSlots(["2027-02-01T15:00:00.000Z"], NOW).ok, false);
  assert.equal(normalizeSlots([], NOW).ok, false);
});

test("a weekly schedule keeps the day and time marks", () => {
  const starts = ["", "19:00", "", "19:00", "", "", ""];
  const week = normalizeWeekStarts(starts);
  assert.equal(week.ok, true);
  if (week.ok) assert.equal(formatWeekLabel(week.value), "Вт 19:00, Чт 19:00");
  assert.equal(
    groupBookDraft("Бокс", "Зал единоборств BronxGym", ["16:00", "", "16:00", "", "16:00", "", ""]),
    "Здравствуйте,\nхочу записаться на группу «Бокс» в клубе Зал единоборств BronxGym с таким расписанием:\n• Пн 16:00\n• Ср 16:00\n• Пт 16:00",
  );
  if (week.ok) {
    assert.deepEqual(weekConfirmLines(week.value), ["Вт 19:00", "Чт 19:00"]);
    assert.equal(
      sessionConfirmHtml("group", weekConfirmLines(week.value)),
      "<p>Подтверждаем запись на групповую тренировку</p><ul><li>Вт 19:00</li><li>Чт 19:00</li></ul>",
    );
  }
  assert.equal(
    sessionConfirmHtml("personal", [formatSlotLabel("2026-12-16T15:00:00.000Z")]),
    "<p>Подтверждаем запись на персональную тренировку</p><ul><li>16 декабря, ср, 18:00</li></ul>",
  );
  assert.equal(normalizeWeekStarts(["", "", "", "", "", "", ""]).ok, false);
  assert.equal(normalizeWeekStarts(["19:00"]).ok, false);
  const open = openWeekSession("client", week.ok ? week.value : []);
  const confirmed = answerSession(open, "trainer", "confirm", null, null);
  assert.equal(confirmed.ok, true);
  if (confirmed.ok) assert.equal(confirmed.value.state.status, "confirmed");
  const card = sessionCard(
    { id: "1", status: "open", awaiting: "trainer", slots: [], chosen: null, weekStarts: starts },
    "trainer",
  );
  assert.equal(card.week?.[1]?.time, "19:00");
  assert.equal(card.chosenLabel, "Вт 19:00, Чт 19:00");
  assert.equal(card.headline, "Клиент запросил запись в группу:");
  assert.equal(card.yours, true);
  const asked = sessionCard(
    { id: "1", status: "open", awaiting: "trainer", slots: [], chosen: null, weekStarts: starts },
    "client",
  );
  assert.equal(asked.headline, "Вы запросили запись в группу:");
  assert.equal(asked.declineNote, "Тренер увидит это расписание отклонённым.");
  assert.equal(card.declineNote, "Клиент увидит это расписание отклонённым.");
  assert.equal(asked.yours, false);
  const accepted = sessionCard(
    { id: "1", status: "confirmed", awaiting: null, slots: [], chosen: null, weekStarts: starts },
    "trainer",
  );
  assert.equal(accepted.headline, "Подтверждено");
  assert.equal(accepted.waitLabel, "Подтверждено");
  const two = answerSession(open, "trainer", "counter", null, ["2026-12-16T15:00:00.000Z", "2026-12-17T07:00:00.000Z"], NOW);
  assert.equal(two.ok, false);
  const one = answerSession(open, "trainer", "counter", null, ["2026-12-16T15:00:00.000Z"], NOW);
  assert.equal(one.ok, true);
  if (one.ok) assert.deepEqual(one.value.state.slots, ["2026-12-16T15:00:00.000Z"]);
});

test("a time that already passed cannot be confirmed, and a repeat of the same confirmation stays quiet", () => {
  const slots = ["2026-12-16T15:00:00.000Z"];
  const open = openSession("client", slots);
  const missed = answerSession(open, "trainer", "confirm", slots[0], null, Date.parse("2026-12-16T15:02:00.000Z"));
  assert.equal(missed.ok, false);
  const ahead = answerSession(open, "trainer", "confirm", slots[0], null, Date.parse("2026-12-16T14:59:30.000Z"));
  assert.equal(ahead.ok, true);
  if (ahead.ok) assert.equal(ahead.value.changed, true);
  const done = answerSession(
    { ...open, status: "confirmed", awaiting: null, chosen: slots[0] },
    "trainer",
    "confirm",
    slots[0],
    null,
    Date.parse("2026-12-16T15:02:00.000Z"),
  );
  assert.equal(done.ok, true);
  if (done.ok) assert.equal(done.value.changed, false);
});

test("the ball moves to the other side, and only that side can close the offer", () => {
  const slots = ["2026-12-16T15:00:00.000Z", "2026-12-17T07:00:00.000Z"];
  const open = openSession("client", slots);
  assert.equal(open.awaiting, "trainer");
  assert.equal(answerSession(open, "client", "confirm", slots[0], null, NOW).ok, false);
  const confirmed = answerSession(open, "trainer", "confirm", slots[0], null, NOW);
  assert.equal(confirmed.ok, true);
  if (confirmed.ok) {
    assert.equal(confirmed.value.changed, true);
    assert.equal(confirmed.value.state.status, "confirmed");
    assert.equal(confirmed.value.state.chosen, slots[0]);
    assert.equal(answerSession(confirmed.value.state, "trainer", "confirm", slots[0], null, NOW).ok && true, true);
  }
  const countered = answerSession(open, "trainer", "counter", null, [slots[1]], NOW);
  assert.equal(countered.ok, true);
  if (countered.ok) assert.equal(countered.value.state.awaiting, "client");
  const declined = answerSession(open, "trainer", "decline", null, null, NOW);
  assert.equal(declined.ok, true);
  if (declined.ok) assert.equal(declined.value.state.status, "declined");
  const card = sessionCard(
    { id: "1", status: "open", awaiting: "trainer", slots, chosen: null, lines: open.lines },
    "trainer",
    "trainer",
    NOW,
  );
  assert.equal(card.yours, true);
  assert.equal(card.waitLabel, "Ваш ответ");
  assert.equal(card.headline, "Клиент запросил тренировку:");
  assert.equal(card.declineNote, "Клиент увидит это время зачёркнутым.");
  const waiting = sessionCard(
    { id: "1", status: "open", awaiting: "trainer", slots, chosen: null, lines: open.lines },
    "client",
    "trainer",
    NOW,
  );
  assert.equal(waiting.yours, false);
  assert.equal(waiting.waitLabel, "Ожидает ответа тренера");
  assert.equal(waiting.headline, "Вы запросили тренировку:");
  assert.equal(waiting.declineNote, "Тренер увидит это время зачёркнутым.");
  const waitingClub = sessionCard(
    { id: "1", status: "open", awaiting: "trainer", slots, chosen: null, lines: open.lines },
    "client",
    "club",
    NOW,
  );
  assert.equal(waitingClub.waitLabel, "Ожидает ответа клуба");
  assert.equal(waitingClub.headline, "Вы запросили тренировку:");
  assert.equal(waitingClub.declineNote, "Клуб увидит это время зачёркнутым.");
  const clubOffer = sessionCard(
    { id: "1", status: "open", awaiting: "client", slots: [slots[0]], chosen: null },
    "client",
    "club",
    NOW,
  );
  assert.equal(clubOffer.headline, "Клуб предложил тренировку:");
  assert.equal(clubOffer.waitLabel, "Ваш ответ");
  assert.equal(clubOffer.declineNote, "Клуб увидит это время зачёркнутым.");
  const clubAsked = sessionCard(
    { id: "1", status: "open", awaiting: "client", slots: [slots[0]], chosen: null },
    "trainer",
    "club",
    NOW,
  );
  assert.equal(clubAsked.headline, "Вы предложили тренировку:");
  assert.equal(clubAsked.waitLabel, "Ожидает ответа клиента");
  const one = answerSession(open, "trainer", "decline", slots[0], null);
  assert.equal(one.ok, true);
  if (one.ok) {
    assert.equal(one.value.state.status, "open");
    assert.deepEqual(one.value.state.slots, [slots[1]]);
    assert.equal(one.value.state.lines[0]?.struck, true);
  }
  const two = answerSession(open, "trainer", "counter", slots[0], ["2026-12-18T07:00:00.000Z", "2026-12-18T08:00:00.000Z"]);
  assert.equal(two.ok, false);
  const swapped = answerSession(open, "trainer", "counter", slots[0], ["2026-12-18T07:00:00.000Z"]);
  assert.equal(swapped.ok, true);
  if (swapped.ok) {
    assert.equal(swapped.value.state.lines[0]?.struck, true);
    assert.equal(swapped.value.state.lines[1]?.nest, true);
    assert.equal(swapped.value.state.lines[1]?.for, "client");
    assert.equal(swapped.value.state.lines[2]?.start, slots[1]);
    assert.equal(swapped.value.state.awaiting, null);
    const shown = sessionCard(
      {
        id: "1",
        status: "open",
        awaiting: null,
        slots: swapped.value.state.slots,
        chosen: null,
        lines: swapped.value.state.lines,
      },
      "client",
      "trainer",
      NOW,
    );
    assert.equal(shown.lines[0]?.struck, true);
    assert.equal(shown.lines[1]?.yours, true);
    assert.equal(shown.headline, "Вы запросили тренировку:");
  }
});

test("a confirmed booking can be cancelled, and a past open card is marked", () => {
  const slots = ["2026-12-16T15:00:00.000Z"];
  const open = openSession("client", slots);
  const confirmed = answerSession(open, "trainer", "confirm", slots[0], null, NOW);
  assert.equal(confirmed.ok, true);
  if (!confirmed.ok) return;
  const cancelled = answerSession(confirmed.value.state, "client", "cancel", null, null, NOW);
  assert.equal(cancelled.ok, true);
  if (cancelled.ok) assert.equal(cancelled.value.state.status, "cancelled");
  const expired = sessionCard(
    { id: "1", status: "open", awaiting: "trainer", slots, chosen: null, lines: open.lines },
    "trainer",
    "trainer",
    Date.parse("2026-12-16T15:02:00.000Z"),
  );
  assert.equal(expired.waitLabel, "Время прошло");
  assert.equal(expired.lines[0]?.past, true);
  assert.equal(answerSession(open, "trainer", "cancel", null, null, NOW).ok, false);
});
