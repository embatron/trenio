import assert from "node:assert/strict";
import test from "node:test";

import { clubPromoQuote, formatClubRub } from "./pricing";

test("one month of club promotion is 49 rubles", () => {
  const month = clubPromoQuote(1);
  assert.equal(month.list, 4900);
  assert.equal(month.total, 4900);
  assert.equal(month.save, 0);
  assert.equal(month.perMonth, 4900);
  assert.equal(month.gain, "Без скидки");

  const quarter = clubPromoQuote(3);
  assert.equal(quarter.list, 14700);
  assert.equal(quarter.total, 13965);
  assert.equal(quarter.save, 735);
  assert.equal(quarter.perMonth, 4655);
  assert.equal(quarter.gain, "139,65 руб. вместо 147 руб. · −7,35 руб.");

  const half = clubPromoQuote(6);
  assert.equal(half.list, 29400);
  assert.equal(half.total, 26460);
  assert.equal(half.save, 2940);
  assert.equal(half.perMonth, 4410);
  assert.equal(half.gain, "264,60 руб. вместо 294 руб. · −29,40 руб.");

  const year = clubPromoQuote(12);
  assert.equal(year.list, 58800);
  assert.equal(year.total, 47040);
  assert.equal(year.save, 11760);
  assert.equal(year.perMonth, 3920);
  assert.equal(year.gain, "470,40 руб. вместо 588 руб. · −117,60 руб.");
  assert.equal(formatClubRub(4900), "49 руб.");
  assert.equal(formatClubRub(3920), "39,20 руб.");
});
