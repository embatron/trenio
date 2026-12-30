import assert from "node:assert/strict";
import test from "node:test";

import {
  belarusMobileOperator,
  clubGalleryFileKind,
  clubGalleryPhotos,
  clubGroupIssue,
  clubGroups,
  clubPassIssue,
  clubPassPrices,
  clubPasses,
  clubDraftsSettled,
  clubQuestionIssue,
  newClubRowId,
  clubPromotionImage,
  clubPromotions,
  CLUB_PASS_LIMIT,
  clubLogoFits,
  CLUB_PLACE_LIMIT,
  MAX_CLUB_SPORTS,
  CLUB_PHOTO_CAPTION_MAX,
  CLUB_PROMOTION_LIMIT,
  clubPhoneMark,
  collectClubPhones,
  constrainClubPhoneInput,
  publicClubContacts,
} from "./rules";

test("Belarus mobiles map to A1, MTS, and life by prefix", () => {
  assert.equal(belarusMobileOperator("+375 44 755-20-00"), "a1");
  assert.equal(belarusMobileOperator("+375 29 155-20-00"), "a1");
  assert.equal(belarusMobileOperator("+375 29 755-20-00"), "mts");
  assert.equal(belarusMobileOperator("+375 33 123-45-67"), "mts");
  assert.equal(belarusMobileOperator("+375 25 123-45-67"), "life");
  assert.equal(belarusMobileOperator("+375 29 455-20-00"), null);
  assert.equal(belarusMobileOperator("не телефон"), null);
});

test("a club keeps at most three unique mobiles and skips an empty country code", () => {
  assert.deepEqual(
    collectClubPhones(["+375", "+375 29 755-20-00", "375447552000", "+375 29 755-20-00"]),
    { phones: ["+375 29 755-20-00", "+375 44 755-20-00"], error: null },
  );
  assert.deepEqual(collectClubPhones(["+375 17 200-00-00", "80162123456"]), {
    phones: ["+375 17 200-00-00", "+375 162 12-34-56"],
    error: null,
  });
  assert.equal(constrainClubPhoneInput("375172000000"), "+375 17 200-00-00");
  assert.equal(constrainClubPhoneInput("375162123456"), "+375 162 12-34-56");
  assert.equal(constrainClubPhoneInput("+375 44 7552000"), "+375 44 755-20-00");
  assert.equal(clubPhoneMark("+375 17 200-00-00"), "city");
  assert.equal(clubPhoneMark("+375 29 755-20-00"), "mts");
  assert.equal(clubPhoneMark("+375 29 455-20-00"), "handset");
  assert.equal(
    collectClubPhones(["+375 99 123-45-67"]).error,
    "Укажите номер Беларуси: мобильный +375 25/29/33/44 или городской 15/16/17/21/22/23.",
  );
  assert.equal(
    collectClubPhones([
      "+375 29 111-11-11",
      "+375 33 222-22-22",
      "+375 25 333-33-33",
      "+375 44 444-44-44",
    ]).error,
    "У клуба может быть не больше трёх телефонов.",
  );
});

test("the public set is phones plus one site, Telegram, and Instagram", () => {
  const result = publicClubContacts({
    phones: ["+375 29 755-20-00", "+375 44 755-20-00"],
    website: "https://bronxgym.by/",
    telegram: "@BronxGymAccountBot",
    instagram: "https://www.instagram.com/bronxgym.by/",
    email: "",
  });
  assert.equal(result.error, null);
  assert.deepEqual(
    result.contacts.map((contact) => contact.kind),
    ["phone", "phone", "website", "telegram", "instagram"],
  );
  assert.equal(publicClubContacts({ phones: ["+375"] }).error, "Добавьте публичный контакт.");
  for (const website of [
    "javascript:alert(1)",
    "data:text/html,hi",
    "http://bronxgym.by",
    "https://user:secret@bronxgym.by/path",
  ]) {
    assert.equal(
      publicClubContacts({ phones: [], website }).error,
      "Ссылка должна начинаться с https://",
      website,
    );
  }
  assert.equal(
    publicClubContacts({ phones: [], website: "не ссылка" }).error,
    "Добавьте полную ссылку, начинающуюся с https://",
  );
  assert.equal(
    publicClubContacts({ phones: [], telegram: "<script>alert(1)</script>" }).error,
    "Укажите Telegram как @имя или ссылку t.me/…",
  );
  assert.equal(
    publicClubContacts({ phones: [], instagram: "https://evil.example/instagram.com" }).error,
    "Добавьте ссылку на профиль Instagram.",
  );
  assert.equal(
    publicClubContacts({ phones: [], email: "не почта" }).error,
    "Введите корректный e-mail.",
  );
  const saved = publicClubContacts({
    phones: [],
    email: "Club@Example.COM",
    website: "https://bronxgym.by/path",
  });
  assert.equal(saved.error, null);
  assert.equal(saved.contacts.find((contact) => contact.kind === "email")?.value, "club@example.com");
});

test("promotions and passes drop empty titles, foreign images, and rows past the cap", () => {
  const slug = "bronxgym-minsk-c858ba9e";
  const long = `${"<script>alert(1)</script> "}${"А".repeat(300)}`;
  const promotions = clubPromotions(
    [
      { title: "  ", text: long, image: "javascript:alert(1)" },
      ...Array.from({ length: CLUB_PROMOTION_LIMIT + 2 }, (_, index) => ({
        id: `promo-${index}-ok`,
        title: index === 0 ? long : `Акция ${index}`,
        text: long,
        until: index === 0 ? "вчера" : "2026-12-31",
        image: index === 0 ? `/images/clubs/${slug}/promos/abc123def456.jpg?x=1` : `/images/clubs/other/promos/abc123def456.jpg`,
      })),
    ],
    slug,
  );
  assert.equal(promotions.length, CLUB_PROMOTION_LIMIT);
  assert.equal(promotions[0]?.title.length, 80);
  assert.equal(promotions[0]?.text.length, 240);
  assert.equal(promotions[0]?.until, "");
  assert.equal(promotions[0]?.image, "");
  assert.equal(promotions[0]?.title.includes("<script>"), true);

  const passes = clubPasses([
    { title: "", price: "0", note: long },
    { title: "Без цены", period: "месяц" },
    ...Array.from({ length: CLUB_PASS_LIMIT + 3 }, (_, index) => ({
      title: `Абонемент ${index} ${long}`,
      price: long,
      period: long,
      note: long,
    })),
  ]);
  assert.equal(passes.length, CLUB_PASS_LIMIT);
  assert.equal(passes[0]?.title.length, 80);
  assert.equal(passes[0]?.price.length, 40);
  assert.equal(passes[0]?.note.length, 240);
  assert.equal(passes[0]?.featured, false);
  assert.equal(clubPasses([{ title: "Утро", price: "90", period: "месяц", featured: true }])[0]?.featured, true);
  assert.equal(clubPasses([{ title: "Утро", price: "90", period: "месяц", featured: "yes" }])[0]?.featured, false);
  assert.equal(clubPasses([{ title: "Утро", featured: true }]).length, 0);
  assert.equal(clubPassIssue({ price: "", period: "месяц" }), "Укажите цену.");
  assert.equal(clubPassIssue({ price: "90", period: "" }), "Укажите длительность.");
  assert.deepEqual(clubPassPrices("Восемь занятий. Было 240 BYN.", ""), {
    note: "Восемь занятий.",
    oldPrice: "240",
  });
  assert.equal(clubPasses([{ title: "Утро", price: "90", period: "месяц", oldPrice: "120" }])[0]?.oldPrice, "120");
  assert.equal(
    clubPasses([{ title: "Утро", price: "90", period: "месяц", note: "Зал. Было 150 BYN." }])[0]?.oldPrice,
    "150",
  );
  assert.equal(
    clubPasses([{ title: "Утро", price: "90", period: "месяц", note: "Зал. Было 150 BYN." }])[0]?.note,
    "Зал.",
  );
});

test("a club row id stays a uuid when randomUUID is missing", () => {
  const source = globalThis.crypto;
  const original = source.randomUUID;
  Object.defineProperty(source, "randomUUID", { value: undefined, configurable: true });
  try {
    const id = newClubRowId();
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(clubGroups([{ id, title: "Бокс", starts: ["19:00"] }])[0]?.id, id);
  } finally {
    Object.defineProperty(source, "randomUUID", { value: original, configurable: true });
  }
});

test("groups keep seven clocks and drop a row with no title or no time", () => {
  const [row] = clubGroups([
    { id: "boxing-evening", title: "Бокс", starts: ["19:00", "", "19:00", "99:00", "7:05"] },
    { title: "", starts: ["", ""] },
    { starts: ["18:00"] },
  ]);
  assert.equal(row?.title, "Бокс");
  assert.equal(row?.trainerSlug, "");
  assert.deepEqual(row?.starts, ["19:00", "", "19:00", "", "7:05", "", ""]);
  assert.equal(
    clubGroups([{ title: "Бокс", starts: ["19:00"], trainerSlug: "Ivan_Coach" }])[0]?.trainerSlug,
    "ivan_coach",
  );
  assert.equal(clubGroups([{ title: "Бокс", starts: ["19:00"], trainerSlug: "не slug" }])[0]?.trainerSlug, "");
  assert.equal(clubGroups([{ starts: ["18:00"] }]).length, 0);
  assert.equal(clubGroups([{ title: "Бокс", starts: [] }]).length, 0);
  assert.equal(clubGroups([{ title: "", starts: [] }]).length, 0);
  assert.equal(clubGroupIssue({ title: "", starts: ["19:00"] }), "Укажите название группы.");
  assert.equal(clubGroupIssue({ title: "Бокс", starts: ["19:00"] }), "Укажите тренера.");
  assert.equal(clubGroupIssue({ title: "Бокс", trainerSlug: "ivan_coach", starts: [""] }), "Укажите время хотя бы в один день.");
  assert.equal(clubGroupIssue({ title: "Бокс", trainerSlug: "ivan_coach", starts: ["19"] }), "Время пишите как 19:00.");
  assert.equal(clubQuestionIssue({ question: "Цена?", answer: "" }), "Укажите ответ.");
  assert.equal(clubDraftsSettled({ questions: [{ question: "Цена?", answer: "" }] }), false);
  assert.equal(clubDraftsSettled({ questions: [{ question: "", answer: "" }] }), true);
  assert.equal(clubDraftsSettled({ questions: [{ question: "Цена?", answer: "90 BYN" }] }), true);
  assert.equal(clubDraftsSettled({ passes: [{ price: "90", period: "" }] }), false);
  assert.equal(clubDraftsSettled({ groups: [{ title: "Бокс", starts: [""] }] }), false);
  assert.equal(clubDraftsSettled({ groups: [{ title: "Бокс", starts: ["19:00"] }] }), false);
  assert.equal(clubDraftsSettled({ groups: [{ title: "Бокс", trainerSlug: "ivan_coach", starts: ["19:00"] }] }), true);
});

test("a promotion keeps only this club's stored JPEG", () => {
  const slug = "bronxgym-minsk-c858ba9e";
  const image = `/images/clubs/${slug}/promos/abc123def456.jpg`;
  assert.equal(clubPromotionImage(image, slug), image);
  assert.equal(clubPromotionImage("/images/clubs/other/promos/abc123def456.jpg", slug), "");
  assert.equal(clubPromotionImage("javascript:alert(1)", slug), "");
  const dotted = "bronx.gym_minsk";
  const dottedImage = `/images/clubs/${dotted}/promos/abc123def456.jpg`;
  assert.equal(clubPromotionImage(dottedImage, dotted), dottedImage);
  assert.equal(clubPromotionImage(`/images/clubs/bronxXgym_minsk/promos/abc123def456.jpg`, dotted), "");
  const [row] = clubPromotions([{ id: "bronx-trial", title: "Пробная", image }], slug);
  assert.equal(row?.image, image);
});

test("a club gallery keeps at most thirty photos, including repeats and captions", () => {
  const photos = Array.from({ length: 32 }, (_, index) => `/images/clubs/photo-${index}.jpg`);
  const kept = clubGalleryPhotos(["", ...photos]);
  assert.equal(kept.length, 30);
  assert.equal(kept[0].path, photos[0]);
  assert.equal(kept[0].caption, "");
  assert.equal(kept[29].path, photos[29]);
  const hostile = `<script>alert(1)</script>${"ё".repeat(100)}`;
  const [captioned] = clubGalleryPhotos([{ path: "/images/clubs/hall.jpg", caption: hostile }]);
  assert.equal(captioned?.caption.length, CLUB_PHOTO_CAPTION_MAX);
  assert.equal(captioned?.caption.startsWith("<script>"), true);
  assert.deepEqual(
    clubGalleryPhotos([
      "javascript:alert(1)",
      "data:image/svg+xml,x",
      "//evil.example/a.jpg",
      "/images/../secret.jpg",
      "/images/a b.jpg",
      { path: "https://evil.example/a.jpg", caption: "x" },
    ]),
    [],
  );
  assert.deepEqual(
    clubGalleryPhotos(["/a.jpg", { path: "/b.jpg", caption: "  Зал  " }, "/a.jpg"]),
    [
      { path: "/a.jpg", caption: "" },
      { path: "/b.jpg", caption: "Зал" },
      { path: "/a.jpg", caption: "" },
    ],
  );
  assert.deepEqual(clubGalleryPhotos([{ path: "/videos/clubs/hall.mp4", caption: "Зал" }, "/clip.webm"]), [
    { path: "/videos/clubs/hall.mp4", caption: "Зал", kind: "video" },
    { path: "/clip.webm", caption: "", kind: "video" },
  ]);
});

test("a club keeps at most twelve directions", () => {
  assert.equal(MAX_CLUB_SPORTS, 12);
});

test("a club keeps one address", () => {
  assert.equal(CLUB_PLACE_LIMIT, 1);
});

test("a club logo is at least 480 by 480", () => {
  assert.equal(clubLogoFits(480, 480), true);
  assert.equal(clubLogoFits(479, 480), false);
  assert.equal(clubLogoFits(800, 479), false);
});

test("a gallery file is a photo or a video by its format", () => {
  assert.equal(clubGalleryFileKind("hall.JPG", ""), "image");
  assert.equal(clubGalleryFileKind("clip.mp4", ""), "video");
  assert.equal(clubGalleryFileKind("clip.webm", "video/webm"), "video");
  assert.equal(clubGalleryFileKind("photo", "image/png"), "image");
  assert.equal(clubGalleryFileKind("phone.mov", "video/quicktime"), "");
  assert.equal(clubGalleryFileKind("notes.pdf", "application/pdf"), "");
});
