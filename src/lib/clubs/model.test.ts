import assert from "node:assert/strict";
import test from "node:test";

import {
  canOwnerPublishClub,
  ownerMayChangeClubStatus,
  clubRequiredIssues,
  clubSlug,
  clubSlugBase,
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
  assert.equal(isPublishedClub({ status: "published" }), true);
  assert.equal(isPublishedClub({ status: "draft" }), false);
  assert.equal(isPublishedClub({ status: "hidden" }), false);
  assert.equal(ownerMayChangeClubStatus("draft"), true);
  assert.equal(ownerMayChangeClubStatus("published"), true);
  assert.equal(ownerMayChangeClubStatus("declined"), false);
});
