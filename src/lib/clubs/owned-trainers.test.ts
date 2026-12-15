import assert from "node:assert/strict";
import test from "node:test";

import { clubTrainerCardSchema } from "./owned-trainers";

const card = {
  lastName: "",
  headline: "Тренер по боксу",
  bio: "Ёжик учит боксу спокойно и без спешки",
  sportSlugs: ["boks"],
  city: "Минск",
  places: [],
  instagram: "",
  telegram: "",
  priceFrom: null,
  experienceYears: 0,
  formats: [],
  audiences: [],
};

test("a club trainer name keeps symbols inside 100 characters and refuses a longer one", () => {
  const given = `<script>alert(1)</script> ${"Ёё".repeat(12)}`;
  const ok = clubTrainerCardSchema.safeParse({ ...card, firstName: given });
  assert.equal(ok.success, true);
  if (ok.success) assert.equal(ok.data.firstName, given);

  const tooLong = clubTrainerCardSchema.safeParse({ ...card, firstName: `${given}${"я".repeat(51)}` });
  assert.equal(tooLong.success, false);
  if (!tooLong.success) assert.equal(tooLong.error.issues[0]?.message, "Имя не длиннее 100 символов.");
});
