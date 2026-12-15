import assert from "node:assert/strict";
import test from "node:test";

import { clubPromoQuote, formatClubAmount, formatClubByn } from "./pricing";

test("one month of club promotion is 49 BYN", () => {
  const month = clubPromoQuote(1);
  assert.equal(month.list, 4900);
  assert.equal(month.total, 4900);
  assert.equal(month.save, 0);
  assert.equal(month.perMonth, 4900);

  const quarter = clubPromoQuote(3);
  assert.equal(quarter.list, 14700);
  assert.equal(quarter.total, 13965);
  assert.equal(quarter.save, 735);
  assert.equal(quarter.perMonth, 4655);
  assert.equal(formatClubAmount(quarter.list), "147");
  assert.equal(formatClubByn(quarter.total), "139,65\u00a0BYN");

  const half = clubPromoQuote(6);
  assert.equal(half.list, 29400);
  assert.equal(half.total, 26460);
  assert.equal(half.save, 2940);
  assert.equal(half.perMonth, 4410);

  const year = clubPromoQuote(12);
  assert.equal(year.list, 58800);
  assert.equal(year.total, 47040);
  assert.equal(year.save, 11760);
  assert.equal(year.perMonth, 3920);
  assert.equal(formatClubByn(4900), "49\u00a0BYN");
  assert.equal(formatClubByn(3920), "39,20\u00a0BYN");
});
