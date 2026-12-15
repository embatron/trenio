import assert from "node:assert/strict";
import test from "node:test";

import { clubPromoQuote, formatClubRub } from "./pricing";

test("one month of club promotion is 39 rubles", () => {
  const month = clubPromoQuote(1);
  assert.equal(month.list, 3900);
  assert.equal(month.total, 3900);
  assert.equal(month.save, 0);
  assert.equal(month.perMonth, 3900);
  assert.equal(month.gain, "Без скидки");

  const quarter = clubPromoQuote(3);
  assert.equal(quarter.list, 11700);
  assert.equal(quarter.total, 11115);
  assert.equal(quarter.save, 585);
  assert.equal(quarter.perMonth, 3705);
  assert.equal(quarter.gain, "111,15 руб. вместо 117 руб. · −5,85 руб.");

  const half = clubPromoQuote(6);
  assert.equal(half.list, 23400);
  assert.equal(half.total, 21060);
  assert.equal(half.save, 2340);
  assert.equal(half.perMonth, 3510);
  assert.equal(half.gain, "210,60 руб. вместо 234 руб. · −23,40 руб.");

  const year = clubPromoQuote(12);
  assert.equal(year.list, 46800);
  assert.equal(year.total, 37440);
  assert.equal(year.save, 9360);
  assert.equal(year.perMonth, 3120);
  assert.equal(year.gain, "374,40 руб. вместо 468 руб. · −93,60 руб.");
  assert.equal(formatClubRub(3900), "39 руб.");
  assert.equal(formatClubRub(3120), "31,20 руб.");
});
