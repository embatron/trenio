import assert from "node:assert/strict";
import test from "node:test";

import { PHONE_MESSAGE_SMS, phoneMessageLinkSms, phoneMessageSmsDue } from "./phone-sms";

const today = "2026-12-01";

test("a phone login gets one message SMS on a day the other person spoke last", () => {
  assert.equal([...PHONE_MESSAGE_SMS].length <= 70, true);
  assert.match(PHONE_MESSAGE_SMS, /^Trenio\.by: /);
  assert.equal(PHONE_MESSAGE_SMS.includes("http"), false);
  assert.equal(phoneMessageSmsDue({
    phoneLogin: true,
    allowsMessages: true,
    otherSpokeLast: true,
    unread: true,
    sentOn: null,
    today,
  }), true);
  assert.equal(phoneMessageSmsDue({
    phoneLogin: true,
    allowsMessages: true,
    otherSpokeLast: true,
    unread: true,
    sentOn: "2026-11-30",
    today,
  }), true);
  assert.equal(phoneMessageSmsDue({
    phoneLogin: true,
    allowsMessages: true,
    otherSpokeLast: true,
    unread: true,
    sentOn: today,
    today,
  }), false);
  assert.equal(phoneMessageSmsDue({
    phoneLogin: true,
    allowsMessages: true,
    otherSpokeLast: true,
    unread: false,
    sentOn: null,
    today,
  }), false);
});

test("a reply, a mailbox, or a switched-off notice sends nothing", () => {
  assert.equal(phoneMessageSmsDue({
    phoneLogin: true,
    allowsMessages: true,
    otherSpokeLast: false,
    unread: true,
    sentOn: null,
    today,
  }), false);
  assert.equal(phoneMessageSmsDue({
    phoneLogin: false,
    allowsMessages: true,
    otherSpokeLast: true,
    unread: true,
    sentOn: null,
    today,
  }), false);
  assert.equal(phoneMessageSmsDue({
    phoneLogin: true,
    allowsMessages: false,
    otherSpokeLast: true,
    unread: true,
    sentOn: null,
    today,
  }), false);
});

test("the thread link is the only extra, and only on the production dialog", () => {
  const url = "https://trenio.by/me/messages/11111111-1111-4111-8111-111111111111";
  assert.equal(phoneMessageLinkSms(url), `Trenio.by: вам написали. ${url}`);
  assert.throws(() => phoneMessageLinkSms("https://trenio.by/me/messages"));
  assert.throws(() => phoneMessageLinkSms("http://trenio.local/me/messages/948eea41-20e7-4695-9c2b-1e6ba862464b"));
});
