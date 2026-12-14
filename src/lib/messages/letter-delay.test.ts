import assert from "node:assert/strict";
import test from "node:test";

import { keptLetterDelayMs } from "./letter-delay";

const NOW = Date.parse("2026-12-14T12:00:00.000Z");
const TWO_MINUTES = 2 * 60_000;
const MORNING = Date.parse("2026-12-15T06:00:00.000Z") - NOW;

test("a pending morning letter is not pulled forward, and a booking extends a short timer", () => {
  assert.equal(keptLetterDelayMs(null, NOW, TWO_MINUTES), TWO_MINUTES);
  assert.equal(keptLetterDelayMs(NOW - 1_000, NOW, TWO_MINUTES), TWO_MINUTES);
  assert.equal(keptLetterDelayMs(NOW + MORNING, NOW, TWO_MINUTES), MORNING);
  assert.equal(keptLetterDelayMs(NOW + TWO_MINUTES, NOW, MORNING), MORNING);
});
