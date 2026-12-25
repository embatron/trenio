import assert from "node:assert/strict";
import test from "node:test";

import { messagePreview } from "@/lib/messages/schemas";
import { groupCardHtml, passCardHtml, passNoteParts, passPriceParts, readGroupCard, readPassCard } from "@/lib/messages/pass-card";

test("a pass card keeps the price, the term, and the old price", () => {
  const html = passCardHtml({
    price: "150",
    period: "30 дней",
    note: "Восемь занятий. Было 240 BYN.",
  });
  const card = readPassCard(html);
  assert.equal(card?.price, "150");
  assert.equal(card?.period, "30 дней");
  assert.equal(passNoteParts(card?.note ?? "").previous, "240");
  assert.equal(messagePreview(html), "Абонемент, 150 BYN, 30 дней");
  assert.equal(html.includes("trenio-pass"), true);
  assert.equal(card?.featured, false);
  const stored = passCardHtml({
    price: "150",
    oldPrice: "240",
    period: "30 дней",
    note: "Восемь занятий.",
  });
  assert.equal(passPriceParts(readPassCard(stored) ?? { note: "" }).previous, "240");
  assert.equal(passNoteParts(readPassCard(stored)?.note ?? "").text, "Восемь занятий.");
});

test("a recommended pass keeps the star mark", () => {
  const html = passCardHtml({
    price: "90",
    period: "8 занятий",
    note: "Утро",
    featured: true,
  });
  assert.equal(readPassCard(html)?.featured, true);
  assert.equal(messagePreview(html), "Абонемент, 90 BYN, 8 занятий");
});

test("a pass card still reads when the client adds text", () => {
  const html = `${passCardHtml({
    price: "25",
    oldPrice: "40",
    period: "30 дней",
    note: "Разовое для детей.",
  })}<p>Здравствуйте, хочу на групповые.</p>`;
  const card = readPassCard(html);
  assert.equal(card?.price, "25");
  assert.equal(card?.period, "30 дней");
  assert.equal(
    messagePreview(html),
    "Абонемент, 25 BYN, 30 дней. Здравствуйте, хочу на групповые.",
  );
});

test("a group card names the class and the time", () => {
  const html = groupCardHtml({ title: "ОФП", days: "Понедельник, среда, пятница", time: "8:00–9:00" });
  const card = readGroupCard(html);
  assert.equal(card?.title, "ОФП");
  assert.equal(card?.days, "Понедельник, среда, пятница");
  assert.equal(readPassCard(html), null);
  assert.equal(messagePreview(html), "Группа, ОФП, 8:00–9:00");
});
