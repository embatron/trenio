import assert from "node:assert/strict";
import test from "node:test";

import { uniqueOwnedTrainers } from "./owned-trainer-rows";
import { clubTrainerCardSchema } from "./owned-trainers";

const card = {
  lastName: "",
  headline: "Тренер по боксу",
  bio: "Ёжик учит боксу спокойно и без спешки",
  sportSlugs: ["boks"],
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

test("one club trainer card stays one row when it stands on several halls", () => {
  const rows = uniqueOwnedTrainers([
    {
      slug: "mark-probnyi-minsk",
      name: "Марк Пробный",
      photo: "",
      headline: "Бокс",
      city: "Минск",
      status: "draft",
      clubName: "Зал единоборств BronxGym",
      clubSlug: "bronxgym_pushkina",
    },
    {
      slug: "mark-probnyi-minsk",
      name: "Марк Пробный",
      photo: "",
      headline: "Бокс",
      city: "Минск",
      status: "draft",
      clubName: "Зал единоборств BronxGym — копия",
      clubSlug: "zal-kopiya",
    },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.clubSlug, "bronxgym_pushkina");
  assert.equal(rows[0]?.clubName, "Зал единоборств BronxGym, Зал единоборств BronxGym — копия");
  assert.deepEqual(rows[0]?.clubNames, ["Зал единоборств BronxGym", "Зал единоборств BronxGym — копия"]);
});

test("a club trainer card does not ask for a city or an address", () => {
  const ok = clubTrainerCardSchema.safeParse({ ...card, firstName: "Марк" });
  assert.equal(ok.success, true);
});

test("a club trainer card needs at least one sport", () => {
  const empty = clubTrainerCardSchema.safeParse({ ...card, firstName: "Марк", sportSlugs: [] });
  assert.equal(empty.success, false);
  if (!empty.success) assert.equal(empty.error.issues[0]?.message, "Выберите хотя бы один вид спорта.");
});
