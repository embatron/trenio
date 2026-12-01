import assert from "node:assert/strict";
import test from "node:test";

import {
  isUnlistedAccount,
  isUnlistedTrainer,
  profileDirectLabel,
  unlistedPageStatus,
  UNLISTED_TRAINER_EMAIL,
  UNLISTED_TRAINER_SLUG,
} from "./unlisted-trainer";

test("the project lead is the only unlisted trainer", () => {
  assert.equal(UNLISTED_TRAINER_SLUG, "embatron");
  assert.equal(UNLISTED_TRAINER_EMAIL, "embatron@gmail.com");
  assert.equal(isUnlistedTrainer("embatron"), true);
  assert.equal(isUnlistedTrainer(" Embatron "), true);
  assert.equal(isUnlistedTrainer("test-trener"), false);
  assert.equal(isUnlistedTrainer(""), false);
  assert.equal(isUnlistedAccount("Embatron@gmail.com"), true);
  assert.equal(isUnlistedAccount("other@gmail.com"), false);
  assert.equal(unlistedPageStatus("embatron", "published"), "published");
  assert.equal(unlistedPageStatus("embatron", "hidden"), "hidden");
  assert.equal(unlistedPageStatus("test-trener", "published"), "published");
  assert.equal(profileDirectLabel("embatron"), "Написать");
  assert.equal(profileDirectLabel("test-trener"), "Написать тренеру");
});
