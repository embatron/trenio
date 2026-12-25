import assert from "node:assert/strict";
import test from "node:test";

import {
  minskTomorrow,
  sessionReminderChannel,
  sessionReminderClock,
  sessionReminderSms,
} from "./session-remind";

const morning = new Date("2026-12-25T06:00:00.000Z");

test("the reminder day is tomorrow in Minsk, and the SMS fits one segment", () => {
  const tomorrow = minskTomorrow(morning);
  assert.deepEqual(tomorrow, { on: "2026-12-26", mondayIndex: 5 });
  const sms = sessionReminderSms("17:15");
  assert.equal([...sms].length <= 70, true);
  assert.match(sms, /^Trenio\.by: /);
  assert.equal(sms.includes("http"), false);
});

test("only a confirmed booking on tomorrow is reminded", () => {
  const tomorrow = minskTomorrow(morning);
  assert.ok(tomorrow);
  assert.equal(sessionReminderClock({
    status: "confirmed",
    chosenStart: "2026-12-26T14:30:00.000Z",
    weekStarts: null,
    tomorrow,
  }), "17:30");
  assert.equal(sessionReminderClock({
    status: "open",
    chosenStart: "2026-12-26T14:30:00.000Z",
    weekStarts: null,
    tomorrow,
  }), null);
  assert.equal(sessionReminderClock({
    status: "confirmed",
    chosenStart: "2026-12-27T14:30:00.000Z",
    weekStarts: null,
    tomorrow,
  }), null);
  assert.equal(sessionReminderClock({
    status: "confirmed",
    chosenStart: null,
    weekStarts: [null, null, null, null, null, "18:00", null],
    tomorrow,
  }), "18:00");
  assert.equal(sessionReminderClock({
    status: "confirmed",
    chosenStart: null,
    weekStarts: ["17:15", null, "17:15", null, "17:15", null, null],
    tomorrow,
  }), null);
});

test("a mailbox gets the letter, and a phone login gets the SMS", () => {
  assert.equal(sessionReminderChannel({
    email: "anna@example.com",
    emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z"),
    phone: "+375291112233",
    phoneVerifiedAt: new Date("2026-01-02T00:00:00.000Z"),
    allowsMessages: true,
  }), "email");
  assert.equal(sessionReminderChannel({
    email: "pending.1@users.trenio.invalid",
    emailVerifiedAt: null,
    phone: "+375291112233",
    phoneVerifiedAt: new Date("2026-01-02T00:00:00.000Z"),
    allowsMessages: true,
  }), "sms");
  assert.equal(sessionReminderChannel({
    email: "anna@example.com",
    emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z"),
    phone: null,
    phoneVerifiedAt: null,
    allowsMessages: false,
  }), null);
});
