import assert from "node:assert/strict";
import test from "node:test";

import { canonicalInstagramUrl, canonicalTelegramUrl, parseInstagramHandle } from "@/lib/catalog/trainer-welcome";

test("a post link is not an Instagram profile handle", () => {
  assert.equal(parseInstagramHandle("https://instagram.com/p/AbCdEf"), null);
  assert.equal(parseInstagramHandle("https://instagram.com/name/reels"), null);
  assert.equal(parseInstagramHandle("https://www.instagram.com/Shum_Ann/?hl=ru"), "Shum_Ann");
  assert.equal(canonicalInstagramUrl(""), "");
  assert.equal(canonicalInstagramUrl("@Shum_Ann"), "https://www.instagram.com/Shum_Ann");
  assert.equal(canonicalInstagramUrl("https://instagram.com/p/AbCdEf"), null);
  assert.equal(canonicalTelegramUrl(" @trenio_by "), "https://t.me/trenio_by");
  assert.equal(canonicalTelegramUrl("https://t.me/trenio_by"), "https://t.me/trenio_by");
  assert.equal(canonicalTelegramUrl("ab"), null);
  assert.equal(canonicalTelegramUrl(""), "");
});
