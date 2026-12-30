import assert from "node:assert/strict";
import test from "node:test";

import { listCatalogSports, catalogPagePhrase, catalogSportByName, catalogSportPhrase, filterCatalogSports, filterTrainerSports, trainerSportCityLocation, trainerSportCityPath, trainerSportMenu } from "./catalog-sports";
import { trainerIntroPhrase, trainerSportRoles, trainerSportsFromSlugs } from "./sport-taxonomy";
import { BELARUS_CITIES, BELARUS_QUICK_CITIES, filterBelarusCities, resolveBelarusCity } from "./city-taxonomy";
import { editDistance, foldSearchText, keyboardToLatin, keyboardToRussian } from "./query-flex";
import { filterSportSuggestions, quickSportLabels } from "./sport-suggestions";

function edits(value: string): string[] {
  const chars = Array.from(value);
  const out: string[] = [];
  for (let index = 0; index < chars.length; index += 1) {
    out.push(chars.filter((_, at) => at !== index).join(""));
    const doubled = chars.slice();
    const current = doubled[index];
    if (current) doubled.splice(index, 1, current, current);
    out.push(doubled.join(""));
    if (index + 1 < chars.length) {
      const swapped = chars.slice();
      const left = swapped[index];
      const right = swapped[index + 1];
      if (left && right) {
        swapped[index] = right;
        swapped[index + 1] = left;
        out.push(swapped.join(""));
      }
    }
  }
  return [...new Set(out)].filter((item) => item !== value && item.length >= 3);
}

function swapPair(value: string): string {
  const chars = Array.from(value);
  const index = 1;
  const left = chars[index];
  const right = chars[index + 1];
  if (!left || !right) return value;
  chars[index] = right;
  chars[index + 1] = left;
  return chars.join("");
}

test("keyboard layout maps a Russian word onto Latin keys and back", () => {
  assert.equal(keyboardToLatin("привет"), "ghbdtn");
  assert.equal(keyboardToRussian("ghbdtn"), "привет");
  assert.equal(keyboardToRussian("vbycr"), "минск");
  assert.equal(keyboardToRussian("qjuf"), "йога");
  assert.equal(keyboardToRussian("abnytc"), "фитнес");
  assert.equal(editDistance("минск", "мниск", 1), 1);
  assert.equal(editDistance("минск", "пинск", 1), 1);
});

test("every Belarus city survives a Latin keyboard and a swapped pair", () => {
  for (const city of BELARUS_CITIES) {
    const folded = foldSearchText(city);
    const latin = keyboardToLatin(folded);
    assert.equal(resolveBelarusCity(latin), city, latin);
    assert.equal(filterBelarusCities(latin)[0], city, latin);
    if (Array.from(folded).length < 4) continue;
    const typo = swapPair(folded);
    assert.equal(filterBelarusCities(typo)[0], city, typo);
    assert.equal(resolveBelarusCity(typo), city, typo);
  }
});

test("city field fixes a wrong layout, a missing letter, and an extra letter", () => {
  assert.equal(resolveBelarusCity("vbycr"), "Минск");
  assert.equal(resolveBelarusCity("могилев"), "Могилёв");
  assert.equal(resolveBelarusCity("в минске"), "Минск");
  assert.equal(resolveBelarusCity("буда кошелево"), "Буда-Кошелёво");
  assert.equal(resolveBelarusCity("минс"), "Минск");
  assert.equal(resolveBelarusCity("минскк"), "Минск");
  assert.equal(filterBelarusCities("минск").includes("Пинск"), false);
  assert.equal(resolveBelarusCity("го"), null);
  assert.equal(filterBelarusCities("")[0], "Минск");
});

test("every published sport survives a Latin keyboard and a swapped pair", () => {
  for (const sport of listCatalogSports()) {
    const folded = foldSearchText(sport.label);
    const latin = keyboardToLatin(folded);
    assert.equal(catalogSportByName(latin)?.id, sport.id, latin);
    assert.equal(filterCatalogSports(latin, 8)[0]?.id, sport.id, latin);
    if (Array.from(folded).length < 4) continue;
    const typo = swapPair(folded);
    assert.equal(filterCatalogSports(typo, 8)[0]?.id, sport.id, `${sport.label} ${typo}`);
    assert.equal(catalogSportByName(typo)?.id, sport.id, `${sport.label} ${typo}`);
  }
});

test("sport field fixes layout, alias, and a jammed pair without grabbing a neighbour", () => {
  assert.equal(catalogSportByName("qjuf")?.label, "Йога");
  assert.equal(catalogSportByName("йоаг")?.label, "Йога");
  assert.equal(catalogSportByName("abnytc")?.label, "Фитнес");
  assert.equal(catalogSportByName("фитнез")?.label, "Фитнес");
  assert.equal(catalogSportByName("mma")?.label, "MMA");
  assert.equal(catalogSportByName("ььф")?.label, "MMA");
  assert.equal(catalogSportByName("crossfit")?.label, "Кроссфит");
  assert.equal(catalogSportByName("йога")?.level, 2);
  assert.equal(catalogSportByName("тайцзи")?.slug, "tajczi-cigun");
  assert.equal(catalogSportByName("цигун")?.label, "Тайцзи-цигун");
  assert.equal(catalogSportByName("Тайцзи-цигун")?.parentSlug, "yoga");
  assert.equal(catalogSportByName("бо"), null);
  assert.equal(filterSportSuggestions("qjuf")[0], "Йога");
  assert.equal(filterSportSuggestions("йоаг")[0], "Йога");
  assert.ok(filterSportSuggestions("бо").includes("Бокс"));
  assert.ok(filterSportSuggestions("").includes("Бокс"));
  assert.equal(catalogSportByName("лодки"), null);
  assert.ok(filterCatalogSports("лодки", 8).length > 1);
});

test("trainer sport field reads like the catalog and stores a real sport", () => {
  assert.equal(filterTrainerSports("qjuf")[0]?.label, "Йога");
  assert.equal(filterTrainerSports("йоаг")[0]?.label, "Йога");
  assert.equal(filterTrainerSports("бокс")[0]?.label, "Бокс");
  assert.equal(filterTrainerSports("бокс").some((sport) => sport.label === "Кикбоксинг"), false);
  assert.equal(filterTrainerSports(",jrc")[0]?.label, "Бокс");
  assert.equal(filterTrainerSports("ььф")[0]?.label, "MMA");
  assert.equal(filterTrainerSports("mma")[0]?.label, "MMA");
  assert.equal(filterTrainerSports("crossfit")[0]?.label, "Кроссфит");
  assert.equal(filterTrainerSports("boxing")[0]?.label, "Бокс");
  assert.equal(filterTrainerSports("фитнес").length, 11);
  assert.ok(filterTrainerSports("фитнес").every((sport) => sport.level === 2 && sport.parentSlug === "fitnes"));
  assert.ok(filterTrainerSports("фитнез").every((sport) => sport.level === 2 && sport.parentSlug === "fitnes"));
  assert.ok(filterTrainerSports("фитни").every((sport) => sport.level === 2 && sport.parentSlug === "fitnes"));
  assert.equal(filterTrainerSports("фитни").length, 11);
  assert.ok(filterTrainerSports("abnytc").every((sport) => sport.level === 2 && sport.parentSlug === "fitnes"));
  assert.ok(filterTrainerSports("fitness").every((sport) => sport.level === 2 && sport.parentSlug === "fitnes"));
  assert.equal(filterTrainerSports("yoga").some((sport) => sport.label === "Йога"), true);
  assert.equal(filterTrainerSports("swimming")[0]?.label, "Плавание");
  assert.equal(trainerSportMenu("").sports.length, 0);
  assert.ok(trainerSportMenu("").sections.some((section) => section.label === "Фитнес"));
  assert.equal(trainerSportMenu("фитнес").section?.label, "Фитнес");
  assert.equal(trainerSportMenu("фитнес").sports.length, 11);
  assert.equal(trainerSportMenu("фитни").section?.label, "Фитнес");
  assert.equal(trainerSportMenu("крофит").sports[0]?.label, "Кроссфит");
  assert.equal(trainerSportMenu("крофит").section, null);
  assert.equal(catalogSportByName("бо"), null);
  assert.ok(filterTrainerSports("бо").some((sport) => sport.label === "Бокс"));
  assert.ok(filterTrainerSports("бо").every((sport) => sport.level === 2));
  assert.ok(filterTrainerSports("").every((sport) => sport.level === 2));
  assert.ok(filterTrainerSports("").length <= 8);
  assert.ok(filterTrainerSports("yoga").some((sport) => sport.label === "Йога"));
  for (const sport of listCatalogSports()) {
    if (sport.level !== 2) continue;
    const folded = foldSearchText(sport.label);
    if (Array.from(folded).length < 4) continue;
    const typed = keyboardToLatin(folded);
    assert.equal(filterTrainerSports(typed)[0]?.id, catalogSportByName(typed)?.id, sport.label);
  }
});

test("a section can be stored, and the gym phrase drops по", () => {
  assert.equal(catalogSportByName("фитнес")?.level, 1);
  assert.equal(catalogSportByName("тренажерка")?.slug, "trenazherka");
  assert.equal(catalogSportByName("спортзал")?.slug, "trenazherka");
  assert.equal(trainerSportsFromSlugs(["fitnes"]).sports[0]?.label, "Фитнес");
  assert.equal(catalogSportByName("после родов")?.slug, "posle-rodov");
  assert.equal(catalogSportByName("восстановление после родов")?.slug, "posle-rodov");
  assert.equal(catalogSportByName("пилон")?.slug, "pole-dance");
  assert.equal(catalogSportByName("пол-дэнс")?.slug, "pole-dance");
  assert.equal(catalogSportByName("exotic pole")?.slug, "pole-dance");
  assert.equal(catalogSportByName("танцы на пилоне")?.slug, "pole-dance");
  assert.equal(catalogSportByName("хай хилс")?.slug, "high-heels");
  assert.equal(catalogSportByName("girly choreo")?.slug, "girly-choreo");
  assert.equal(catalogSportByName("гирли хорео")?.slug, "girly-choreo");
  assert.equal(catalogSportByName("растяжка")?.slug, "stretching");
  assert.equal(catalogSportByName("стретчинг")?.slug, "stretching");
  assert.equal(catalogSportByName("аэростретчинг")?.slug, "aerostretching");
  assert.equal(catalogSportByName("растяжка в гамаке")?.slug, "aerostretching");
  assert.equal(catalogSportByName("aero stretching")?.slug, "aerostretching");
  assert.equal(trainerSportsFromSlugs(["stretching"]).sports[0]?.label, "Стретчинг (растяжка)");
  assert.equal(trainerSportsFromSlugs(["aerostretching"]).sports[0]?.label, "Аэростретчинг");
  assert.equal(trainerSportsFromSlugs(["aerostretching"]).sports[0]?.parentSlug, "yoga");
  assert.equal(
    trainerIntroPhrase(trainerSportRoles([{ slug: "stretching", label: "Стретчинг (растяжка)" }])),
    "Инструктор по стретчингу",
  );
  assert.equal(
    trainerIntroPhrase(trainerSportRoles([{ slug: "stretching", label: "Растяжка" }])),
    "Инструктор по стретчингу",
  );
  assert.equal(
    trainerIntroPhrase(trainerSportRoles([{ slug: "aerostretching", label: "Аэростретчинг" }])),
    "Инструктор по аэростретчингу",
  );
  assert.equal(trainerSportsFromSlugs(["pole-dance"]).sports[0]?.label, "Pole/Exotic Pole Dance");
  assert.equal(trainerSportsFromSlugs(["pole-dance"]).sports[0]?.parentSlug, "tancy");
  assert.deepEqual(
    listCatalogSports().filter((sport) => sport.parentSlug === "tancy" && sport.level === 2).map((sport) => sport.slug),
    ["sovremennye", "balnye", "hip-hop", "deti", "klassika", "brejking", "chirliding", "pole-dance", "high-heels", "girly-choreo"],
  );
  assert.equal(trainerSportsFromSlugs(["edinoborstva"]).sports[0]?.label, "Единоборства");
  assert.equal(trainerSportsFromSlugs(["yoga"]).sports[0]?.label, "Йога");
  const gym = catalogSportByName("тренажерка");
  assert.ok(gym);
  assert.equal(catalogSportPhrase(gym).po, false);
  assert.equal(catalogSportPhrase(gym).keyword, "тренажёрного зала");
  assert.equal(
    catalogPagePhrase({ locative: "Минске" } as never, gym),
    "Найти инструктора по тренажёрному залу в Минске",
  );
  assert.equal(
    trainerIntroPhrase(trainerSportRoles([{ slug: "fitnes", label: "Фитнес" }])),
    "Фитнес-тренер",
  );
  assert.equal(
    trainerIntroPhrase(trainerSportRoles([{ slug: "trenazherka", label: "Тренажёрный зал" }])),
    "Инструктор тренажёрного зала",
  );
  assert.equal(
    trainerIntroPhrase(trainerSportRoles([{ slug: "krossfit", label: "Кроссфит" }])),
    "Кроссфит-тренер",
  );
  assert.equal(
    trainerIntroPhrase(trainerSportRoles([
      { slug: "yoga", label: "Йога" },
      { slug: "pilates", label: "Пилатес" },
    ])),
    "Инструктор по йоге и пилатесу",
  );
  assert.equal(
    trainerIntroPhrase(trainerSportRoles([
      { slug: "ofk", label: "ОФК" },
      { slug: "lfk", label: "ЛФК" },
    ])),
    "Инструктор ОФК и ЛФК",
  );
  assert.equal(
    trainerIntroPhrase(trainerSportRoles([{ slug: "massazh", label: "Массаж" }])),
    "Массажист",
  );
  assert.equal(
    trainerIntroPhrase(trainerSportRoles([
      { slug: "beg", label: "Бег" },
      { slug: "ofp", label: "ОФП" },
    ])),
    "Тренер по бегу и общефизической подготовке",
  );
  assert.equal(
    trainerIntroPhrase(trainerSportRoles([
      { slug: "trenazherka", label: "Тренажёрный зал" },
      { slug: "nutriciolog", label: "Питание" },
    ])),
    "Инструктор тренажёрного зала и тренер по питанию",
  );
  assert.equal(
    trainerIntroPhrase(trainerSportRoles([
      { slug: "bodibilding", label: "Бодибилдинг" },
      { slug: "silovoj-trening", label: "Силовой тренинг" },
      { slug: "ofp", label: "ОФП" },
      { slug: "fitnes", label: "Фитнес" },
    ])),
    "Тренер по бодибилдингу, силовому тренингу, общефизической подготовке и фитнес-тренер",
  );
  assert.deepEqual(trainerSportCityLocation("minsk", { slug: "fitnes", parentSlug: "fitnes" }), {
    to: "/city/$slug/$sport",
    params: { slug: "minsk", sport: "fitnes" },
  });
  assert.deepEqual(trainerSportCityLocation("minsk", { slug: "yoga", parentSlug: "yoga" }), {
    to: "/city/$slug/$sport/$child",
    params: { slug: "minsk", sport: "yoga", child: "yoga" },
  });
  assert.deepEqual(trainerSportCityLocation("minsk", { slug: "trenazherka", parentSlug: "fitnes" }), {
    to: "/city/$slug/$sport",
    params: { slug: "minsk", sport: "trenazherka" },
  });
  assert.deepEqual(trainerSportCityLocation("", { slug: "fitnes", parentSlug: "fitnes" }), {
    to: "/categories/$slug",
    params: { slug: "fitnes" },
  });
  assert.deepEqual(trainerSportCityLocation("grodno", { slug: "dzyudo", parentSlug: "edinoborstva" }), {
    to: "/city/$slug/$sport",
    params: { slug: "grodno", sport: "dzyudo" },
  });
  assert.equal(
    trainerSportCityPath("grodno", { slug: "dzyudo", parentSlug: "edinoborstva" }),
    "/city/grodno/dzyudo",
  );
});

test("anti-patterns: noise, neighbours, and shared words do not pick a wrong name", () => {
  assert.equal(resolveBelarusCity("олев"), "Лоев");
  assert.equal(filterBelarusCities("олев").includes("Смолевичи"), false);
  assert.equal(resolveBelarusCity("периков"), null);
  assert.deepEqual(filterBelarusCities("периков").slice(0, 2), ["Петриков", "Чериков"]);
  assert.equal(resolveBelarusCity("хинск"), null);
  assert.ok(filterBelarusCities("хинск").includes("Минск"));
  assert.ok(filterBelarusCities("хинск").includes("Пинск"));
  assert.equal(resolveBelarusCity("минск!!!"), "Минск");
  assert.equal(resolveBelarusCity("г. минск"), "Минск");
  assert.equal(resolveBelarusCity("в г. минске"), "Минск");
  assert.equal(resolveBelarusCity("в гомеле"), "Гомель");
  assert.equal(resolveBelarusCity("в Горках"), "Горки");
  assert.equal(filterBelarusCities("Горках")[0], "Горки");
  assert.equal(resolveBelarusCity("в Марьиной Горке"), "Марьина Горка");
  assert.equal(resolveBelarusCity("в Сморгони"), "Смаргонь");
  assert.equal(resolveBelarusCity("го"), null);
  assert.equal(resolveBelarusCity("minsk"), null);
  assert.equal(catalogSportByName("минск"), null);
  assert.equal(catalogSportByName("минск!!!"), null);
  assert.equal(catalogSportByName("yoga"), null);
  assert.equal(catalogSportByName(",jrc")?.label, "Бокс");
  assert.equal(catalogSportByName("скет")?.label, "Скейт");
  assert.equal(catalogSportByName("лодки"), null);
  assert.equal(catalogSportByName("персональный тренер")?.id, "fitnes");
  assert.deepEqual(filterCatalogSports("персональный тренер", 8).map((sport) => sport.id), ["fitnes"]);
  assert.deepEqual(filterSportSuggestions("йога"), ["Йога", "Йога и растяжка"]);
  assert.deepEqual(filterSportSuggestions("qjuf"), ["Йога", "Йога и растяжка"]);
  assert.equal(filterSportSuggestions("бокс")[0], "Бокс");
  assert.equal(filterSportSuggestions("бокс").includes("Кикбоксинг"), false);
  assert.equal(catalogSportByName("го")?.label, "Го");

  assert.deepEqual(filterBelarusCities(""), [...BELARUS_QUICK_CITIES]);
  assert.deepEqual(filterSportSuggestions(""), quickSportLabels());
  for (const query of ["", " ", "в", "...", "аааа", "qwerty", "asdf", "<script>", "a".repeat(300)]) {
    assert.equal(resolveBelarusCity(query), null, query);
    assert.equal(catalogSportByName(query), null, query);
    assert.ok(filterSportSuggestions(query).length <= 8, query);
  }
});

test("a one-letter edit never resolves to a different city that is no closer", () => {
  for (const city of BELARUS_CITIES) {
    const folded = foldSearchText(city);
    for (const typo of edits(folded)) {
      const winner = resolveBelarusCity(typo);
      if (!winner || winner === city) continue;
      const toSource = editDistance(typo, folded, 2);
      const toWinner = editDistance(typo, foldSearchText(winner), 2);
      assert.ok(
        toSource == null || (toWinner != null && toSource > toWinner),
        `${typo} of ${city} -> ${winner}`,
      );
    }
  }
});

test("a one-letter edit never resolves to a sport that is farther than the source", () => {
  for (const sport of listCatalogSports()) {
    const folded = foldSearchText(sport.label);
    if (Array.from(folded).length < 4) continue;
    for (const typo of edits(folded)) {
      const winner = catalogSportByName(typo);
      if (!winner || winner.id === sport.id) continue;
      const toSource = editDistance(typo, folded, 2);
      const toWinner = editDistance(typo, foldSearchText(winner.label), 2);
      assert.ok(
        toSource == null || (toWinner != null && toSource > toWinner),
        `${typo} of ${sport.label} -> ${winner.label}`,
      );
    }
  }
});
