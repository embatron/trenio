import assert from "node:assert/strict";
import test from "node:test";

import {
  canOwnerPublishClub,
  ownerMayChangeClubStatus,
  clubRequiredIssues,
  clubNick,
  clubNickIssue,
  clubNickFromPlace,
  clubNickWithHash,
  CLUB_PATH_SLUG,
  clubSlug,
  clubSlugBase,
  clubCabinetStatus,
  isPublishedClub,
  normalizeClubPart,
} from "./model";

test("club slug is readable, deterministic and suffixed by the stable id", () => {
  const id = "12345678-abcd-4000-8000-000000000000";
  assert.equal(clubSlugBase("Сила", "Минск"), "sila-minsk");
  assert.equal(clubSlug("Сила", "Минск", id), "sila-minsk-12345678");
  assert.equal(clubSlug("Сила", "Минск", id), "sila-minsk-12345678");
  assert.equal(clubSlug("Йога и растяжка", "Гродно", id), "ioga-i-rastyazhka-grodno-12345678");
  assert.equal(clubSlug("<script>Сила</script>", "Минск", id).includes("<"), false);
  assert.equal(clubSlug("Ёлка & Co", "Минск", id).startsWith("elka"), true);
});

test("a club nick is the transliterated name and stays a safe path", () => {
  assert.equal(clubNick("Сила"), "sila");
  assert.equal(clubNick("Йога и растяжка"), "ioga-i-rastyazhka");
  assert.equal(clubNick("Bronx Gym"), "bronx-gym");
  assert.equal(clubNick("<script>Сила</script>").includes("<"), false);
  assert.equal(clubNick("Йога и растяжка для начинающих").length <= 30, true);
  assert.equal(clubNickIssue("sila"), null);
  assert.equal(clubNickIssue(""), "Укажите ник.");
  assert.equal(clubNickIssue("bronx.gym_minsk"), null);
  assert.equal(clubNickIssue("Сила"), "Ник — латиница, цифры, дефис, подчёркивание и точка.");
  assert.equal(clubNickIssue("bronxgym-minsk-"), "Ник — латиница, цифры, дефис, подчёркивание и точка.");
  assert.equal(CLUB_PATH_SLUG.test("bronx.gym_minsk"), true);
  assert.equal(CLUB_PATH_SLUG.test("bronxgym-minsk-"), true);
  assert.equal(CLUB_PATH_SLUG.test("../x"), false);
  assert.equal(clubNickIssue("new"), "Этот ник нельзя использовать.");
  assert.equal(clubNickIssue("ab"), "Ник — от 3 до 30 символов.");
  assert.equal(clubNickIssue("a".repeat(31)), "Ник — от 3 до 30 символов.");
  assert.equal(clubNickFromPlace("Сила", "Минск", "ул. Немига, 5"), "sila-minsk-ul-nemiga-5");
  assert.equal(clubNickFromPlace("Сила", "Минск", "ул. Немига, 5").length <= 30, true);
  assert.equal(clubNickWithHash("sila-minsk-ul-nemiga-5", "a1b2c3"), "sila-minsk-ul-nemiga-5-a1b2c3");
  assert.equal(clubNickWithHash("a".repeat(30), "a1b2c3").length, 30);
  assert.equal(clubNickIssue(clubNickWithHash("a".repeat(30), "a1b2c3")), null);
});

test("club identity is normalized for duplicate matching", () => {
  assert.equal(normalizeClubPart("  Клуб   СИЛА  "), "клуб сила");
  assert.notEqual(
    clubSlug("Сила", "Минск", "aaaaaaaa-aaaa-4000-8000-000000000000"),
    clubSlug("Сила", "Гродно", "aaaaaaaa-aaaa-4000-8000-000000000000"),
  );
});

test("publication requires identity, sport, place and a public contact", () => {
  assert.deepEqual(
    clubRequiredIssues({
      name: "",
      city: "",
      address: "",
      onlineOnly: false,
      sports: [],
      contacts: [],
    }),
    [
      "Укажите название клуба.",
      "Выберите город.",
      "Укажите адрес клуба.",
      "Выберите хотя бы одно направление.",
      "Добавьте публичный контакт.",
    ],
  );
  assert.deepEqual(
    clubRequiredIssues({
      name: "Онлайн",
      city: "Минск",
      address: "",
      onlineOnly: true,
      sports: [{}],
      contacts: [{}],
    }),
    [],
  );
  assert.deepEqual(
    clubRequiredIssues({
      name: "К".repeat(81),
      city: "Минск",
      address: "Немига, 3",
      onlineOnly: false,
      sports: [{}],
      contacts: [{}],
    }),
    ["Название клуба — не длиннее 80 символов."],
  );
});

test("owner publishing needs a verified public channel and public catalog needs published status", () => {
  assert.equal(canOwnerPublishClub({ contacts: [] }), false);
  assert.equal(
    canOwnerPublishClub({
      contacts: [{ kind: "website", value: "https://club.example", verified: false }],
    }),
    false,
  );
  assert.equal(
    canOwnerPublishClub({
      contacts: [{ kind: "phone", value: "+375 29 123-45-67", verified: true }],
    }),
    true,
  );
  assert.equal(clubCabinetStatus("archived"), "draft");
  assert.equal(clubCabinetStatus("draft"), "draft");
  assert.equal(clubCabinetStatus("hidden"), "hidden");
  assert.equal(isPublishedClub({ status: "published" }), true);
  assert.equal(isPublishedClub({ status: "draft" }), false);
  assert.equal(isPublishedClub({ status: "hidden" }), false);
  assert.equal(ownerMayChangeClubStatus("draft"), true);
  assert.equal(ownerMayChangeClubStatus("published"), true);
  assert.equal(ownerMayChangeClubStatus("declined"), false);
});
