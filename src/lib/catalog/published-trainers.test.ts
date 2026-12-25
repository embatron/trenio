import assert from "node:assert/strict";
import test from "node:test";

import {
  catalogSearchFormat,
  matchesCatalogAudience,
  similarTrainers,
  trainerBreadcrumbSport,
  type PublishedTrainer,
} from "./published-trainers";

function trainer(slug: string, sports: Array<[string, string]>, city = "minsk"): PublishedTrainer {
  const listed = sports.map(([sport, parent]) => ({ slug: sport, parentSlug: parent, label: sport }));
  return {
    slug,
    name: slug,
    firstName: slug,
    lastName: "",
    photo: "",
    city: { slug: city, label: city },
    sports: listed,
    primarySport: listed[0] ?? { slug: "", parentSlug: "", label: "" },
    bio: "",
    audiences: ["adult"],
    formats: [],
    phone: "",
    instagram: "",
    telegram: "",
    email: "",
    experience: 0,
    priceFrom: 0,
    district: "",
  };
}

test("similar trainers put the same city and sport ahead of a related section and the rest", () => {
  const kickboxer = trainer("kick", [["kikboksing", "edinoborstva"]]);
  const catalog = [
    trainer("yoga", [["yoga", "yoga"]]),
    trainer("boxer", [["boks", "edinoborstva"]]),
    trainer("other-kick", [["kikboksing", "edinoborstva"]]),
    kickboxer,
  ];
  assert.deepEqual(
    similarTrainers(catalog, kickboxer).map((item) => item.slug),
    ["other-kick", "boxer", "yoga"],
  );
});

test("the same city comes before the same sport in another city", () => {
  const kickboxer = trainer("kick", [["kikboksing", "edinoborstva"]], "minsk");
  const catalog = [
    trainer("far-kick", [["kikboksing", "edinoborstva"]], "grodno"),
    trainer("city-other", [["yoga", "yoga"]], "minsk"),
    trainer("far-rest", [["plavanie", "plavanie"]], "brest"),
    kickboxer,
  ];
  assert.deepEqual(
    similarTrainers(catalog, kickboxer).map((item) => item.slug),
    ["city-other", "far-kick", "far-rest"],
  );
});

test("similar trainers follow the personal catalog rank inside one tier", () => {
  const kickboxer = trainer("kick", [["kikboksing", "edinoborstva"]]);
  const rank: Record<string, number> = { "low-kick": 20, "high-kick": 80 };
  const catalog = [
    trainer("low-kick", [["kikboksing", "edinoborstva"]]),
    trainer("high-kick", [["kikboksing", "edinoborstva"]]),
    kickboxer,
  ];
  const picked = similarTrainers(catalog, kickboxer, 6, (left, right) => rank[right.slug] - rank[left.slug]);
  assert.deepEqual(picked.map((item) => item.slug), ["high-kick", "low-kick"]);
});

test("a card in two categories draws similar trainers from both", () => {
  const both = trainer("both", [["yoga", "yoga"], ["boks", "edinoborstva"]]);
  const catalog = [
    trainer("swim", [["plavanie", "plavanie"]]),
    trainer("yogi", [["yoga", "yoga"]]),
    trainer("boxer", [["boks", "edinoborstva"]]),
    both,
  ];
  assert.deepEqual(similarTrainers(catalog, both).map((item) => item.slug), ["yogi", "boxer", "swim"]);
});

test("a card without a category has no similar trainers", () => {
  const empty = trainer("empty", []);
  assert.deepEqual(similarTrainers([empty, trainer("yoga", [["yoga", "yoga"]])], empty), []);
});

test("the sport crumb stays on the first sport until the visit names another sport on the card", () => {
  const card = trainer("andrey", [
    ["mma", "edinoborstva"],
    ["grepling", "edinoborstva"],
    ["dzyudo", "edinoborstva"],
    ["boks", "edinoborstva"],
  ]);
  assert.equal(trainerBreadcrumbSport(card, undefined).slug, "mma");
  assert.equal(trainerBreadcrumbSport(card, "").slug, "mma");
  assert.equal(trainerBreadcrumbSport(card, "mma").slug, "mma");
  assert.equal(trainerBreadcrumbSport(card, "dzyudo").slug, "dzyudo");
  assert.equal(trainerBreadcrumbSport(card, "boks").slug, "boks");
  assert.equal(trainerBreadcrumbSport(card, "edinoborstva").slug, "mma");
  assert.equal(trainerBreadcrumbSport(card, "yoga").slug, "mma");
  assert.equal(trainerBreadcrumbSport(card, " dzyudo ").slug, "dzyudo");
});

test("similar trainers stay at six", () => {
  const kick = trainer("kick", [["kikboksing", "edinoborstva"]]);
  const catalog = ["a", "b", "c", "d", "e", "f", "g"].map((slug) => trainer(slug, [["kikboksing", "edinoborstva"]]));
  assert.equal(similarTrainers([kick, ...catalog], kick).length, 6);
});

test("для ребёнка matches children and teenagers, and для себя stays adults", () => {
  assert.equal(matchesCatalogAudience(["kid"], "child"), true);
  assert.equal(matchesCatalogAudience(["teen"], "child"), true);
  assert.equal(matchesCatalogAudience(["adult", "teen"], "child"), true);
  assert.equal(matchesCatalogAudience(["adult"], "child"), false);
  assert.equal(matchesCatalogAudience([], "child"), false);
  assert.equal(matchesCatalogAudience(["teen"], "self"), false);
  assert.equal(matchesCatalogAudience([], "self"), true);
  assert.equal(matchesCatalogAudience(["adult"], "adult"), true);
});

test("search format keeps group and treats online or offline as individual", () => {
  assert.equal(catalogSearchFormat("group"), "group");
  assert.equal(catalogSearchFormat("individual"), "individual");
  assert.equal(catalogSearchFormat("online"), "individual");
  assert.equal(catalogSearchFormat("offline"), "individual");
  assert.equal(catalogSearchFormat(undefined), "individual");
});
