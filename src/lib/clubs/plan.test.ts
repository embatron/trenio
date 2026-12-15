import assert from "node:assert/strict";
import test from "node:test";

import { clubPlanLabel, clubPlanOf, clubPromotionActive, formatClubPlanDate, minskDate } from "./plan";

test("a club promotion lasts through the paid day in Minsk", () => {
  assert.equal(clubPromotionActive("2026-12-15", "2026-12-15"), true);
  assert.equal(clubPromotionActive("2026-12-14", "2026-12-15"), false);
  assert.equal(clubPromotionActive(null, "2026-12-15"), false);
  assert.equal(clubPromotionActive("", "2026-12-15"), false);
  assert.equal(clubPromotionActive("завтра", "2026-12-15"), false);
  assert.equal(clubPlanOf("2026-12-15", "2026-12-15"), "promotion");
  assert.equal(clubPlanOf("2026-12-14", "2026-12-15"), "base");
  assert.equal(clubPlanLabel("promotion"), "Продвижение");
  assert.equal(clubPlanLabel("base"), "Базовый");
  assert.equal(formatClubPlanDate("2026-03-15"), "15 марта 2026 г.");
  assert.equal(minskDate(new Date("2026-12-15T21:30:00.000Z")), "2026-12-16");
  assert.equal(minskDate(new Date("2026-12-15T20:30:00.000Z")), "2026-12-15");
});
