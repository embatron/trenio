import assert from "node:assert/strict";
import test from "node:test";

import { formatSlotLabel } from "./sessions";
import {
  cabinetChannel,
  clientTrainingConfirmedSms,
  sessionLetterCopy,
  trainerSessionSms,
} from "./session-notice";

const emailAt = new Date("2026-12-01T10:00:00.000Z");
const phoneAt = new Date("2026-12-02T10:00:00.000Z");

test("the cabinet channel is the one that was confirmed first", () => {
  const both = {
    email: "coach@example.com",
    phone: "+375291112233",
    emailVerifiedAt: emailAt,
    phoneVerifiedAt: phoneAt,
  };
  assert.equal(cabinetChannel(both), "email");
  assert.equal(cabinetChannel({ ...both, emailVerifiedAt: phoneAt, phoneVerifiedAt: emailAt }), "phone");
  assert.equal(cabinetChannel({ ...both, emailVerifiedAt: null }), "phone");
  assert.equal(cabinetChannel({ ...both, phoneVerifiedAt: null }), "email");
  assert.equal(cabinetChannel({ ...both, emailVerifiedAt: null, phoneVerifiedAt: null }), null);
  assert.equal(cabinetChannel({
    ...both,
    email: "pending.11111111-1111-4111-8111-111111111111@users.trenio.invalid",
    emailVerifiedAt: emailAt,
  }), "phone");
});

test("the client confirmation names the date, and the trainer texts stay one SMS", () => {
  const label = formatSlotLabel("2026-12-16T15:00:00.000Z");
  assert.equal(clientTrainingConfirmedSms(label), `Отлично! Ваша тренировка на ${label} подтверждена тренером!`);
  assert.equal(clientTrainingConfirmedSms(label, "club"), `Отлично! Ваша тренировка на ${label} подтверждена клубом!`);
  for (const quote of [
    "Подтверждаем запись на групповую тренировку Вт 19:00 Чт 19:00",
    "Подтверждаем запись на персональную тренировку 16 декабря, ср, 18:00",
    "Подтверждаю тренировку: 16 декабря, ср, 18:00",
    "Хочу записаться: 16 декабря, ср, 18:00",
    "Предлагаю время тренировки: 16 декабря, ср, 18:00",
    "Предлагаю другое время: 16 декабря, ср, 18:00",
    "Не получится: 16 декабря, ср, 18:00",
  ]) {
    const text = trainerSessionSms(quote);
    assert.ok(text);
    assert.match(text, /^Trenio\.by: /);
    assert.equal([...text].length <= 70, true);
    assert.equal(text.includes("http"), false);
  }
  assert.equal(trainerSessionSms("Добрый день"), null);
  assert.equal(sessionLetterCopy("Подтверждаю тренировку: 16 декабря")?.title, "Тренировка подтверждена");
  assert.equal(sessionLetterCopy("Подтверждаем запись на групповую тренировку Пн 16:00")?.title, "Тренировка подтверждена");
  assert.equal(sessionLetterCopy("Подтверждаем запись на персональную тренировку 16 декабря")?.title, "Тренировка подтверждена");
  assert.equal(sessionLetterCopy("Обычное сообщение"), null);
});
