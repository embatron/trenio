import assert from "node:assert/strict";
import test from "node:test";

import { primaryTaxonomyTag, resolveTagText, sharedTopics, taxonomyTagSeeds } from "./tags.ts";

test("every published sport is a tag, and a section is too when its slug is free", () => {
  const seeds = taxonomyTagSeeds();
  assert.equal(seeds.filter((seed) => seed.kind === "sport").length, 111);
  assert.equal(seeds.filter((seed) => seed.kind === "category").length, 12);
  assert.ok(seeds.some((seed) => seed.slug === "boks" && seed.parentSlug === "edinoborstva"));
  assert.equal(seeds.find((seed) => seed.slug === "plavanie")?.label, "Плавание");
  assert.equal(new Set(seeds.map((seed) => seed.slug)).size, seeds.length);
});

test("a catalog name and its spoken form select the sport, not a new tag", () => {
  assert.equal(resolveTagText("бокс")?.slug, "boks");
  assert.equal(resolveTagText("тайскому боксу")?.slug, "tajskij-boks");
  assert.equal(resolveTagText("Осанка")?.kind, "sport");
  assert.equal(resolveTagText("восстановление")?.slug, "reabilitaciya");
  assert.equal(resolveTagText("Коррекция фигуры")?.slug, "figura");
});

test("a theme from trainer descriptions stays a dictionary tag", () => {
  const tag = resolveTagText("похудения");
  assert.equal(tag?.kind, "topic");
  assert.equal(tag?.label, "похудение");
  assert.equal(resolveTagText("с нуля")?.slug, "s-nulya");
});

test("an unknown phrase becomes an author tag, and a scrap does not", () => {
  const tag = resolveTagText("Утренний ритуал");
  assert.equal(tag?.kind, "author");
  assert.equal(tag?.slug, "utrennij-ritual");
  assert.equal(tag?.label, "утренний ритуал");
  assert.equal(resolveTagText("а"), null);
  assert.equal(resolveTagText("https://trenio.by"), null);
});

test("a theme is kept only when three descriptions mention it", () => {
  const texts = [
    "похудение с нуля",
    "программа похудения",
    "похудение для новичков",
    "старт с нуля",
    "выносливость на дистанции",
  ];
  const labels = sharedTopics(texts).map((topic) => topic.label);
  assert.deepEqual(labels, ["Похудение", "С нуля"]);
});

test("the first catalog tag is the rubric", () => {
  const primary = primaryTaxonomyTag([
    { kind: "topic", slug: "pohudenie" },
    { kind: "sport", slug: "boks" },
    { kind: "category", slug: "fitnes" },
  ]);
  assert.equal(primary?.slug, "boks");
});
