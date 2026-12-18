import assert from "node:assert/strict";
import test from "node:test";

import { CLUB_ENTITY, clubAmenityList, clubFieldsFor, clubMayWrite, clubPaid, trainerAffiliation } from "./entity";

test("paid follows the inclusive date and is not a second flag", () => {
  assert.deepEqual(CLUB_ENTITY.paid.values, ["paid", "unpaid"]);
  assert.equal(CLUB_ENTITY.paid.stored, "club_branches.promotion_until");
  assert.equal(clubPaid("2099-01-01"), "paid");
  assert.equal(clubPaid("2000-01-01"), "unpaid");
  assert.equal(clubPaid(null), "unpaid");
  assert.equal(clubMayWrite("staff", "promotionUntil"), true);
  assert.equal(clubMayWrite("owner", "promotionUntil"), false);
});

test("a trainer is from the club or independent", () => {
  assert.equal(trainerAffiliation("branch_created"), "club");
  assert.equal(trainerAffiliation("import"), "independent");
  assert.equal(trainerAffiliation("self"), "independent");
  assert.deepEqual(
    CLUB_ENTITY.trainerAffiliation.values.map((item) => item.id),
    ["club", "independent"],
  );
});

test("each role fills only the fields that role may write", () => {
  assert.equal(clubMayWrite("editor", "headline"), true);
  assert.equal(clubMayWrite("editor", "status"), false);
  assert.equal(clubMayWrite("editor", "trainers"), false);
  assert.equal(clubMayWrite("manager", "trainers"), true);
  assert.equal(clubMayWrite("manager", "status"), false);
  assert.equal(clubMayWrite("owner", "status"), true);
  assert.equal(clubMayWrite("staff", "status"), true);
  const editorKeys = clubFieldsFor("editor").map((field) => field.key);
  assert.equal(editorKeys.includes("amenities"), true);
  assert.equal(editorKeys.includes("promotionUntil"), false);
});

test("amenities keep twenty unique lines", () => {
  const raw = ["Ринг", " ринг ", "", ...Array.from({ length: 25 }, (_, index) => `Зал ${index}`)].join("\n");
  const list = clubAmenityList(raw);
  assert.equal(list[0], "Ринг");
  assert.equal(list.length, 20);
});
