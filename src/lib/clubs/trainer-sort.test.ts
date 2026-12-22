import assert from "node:assert/strict";
import { test } from "node:test";

import { sameTrainerSlugs } from "./trainer-sort.server";

test("reorder accepts the same linked trainers in a new order", () => {
  assert.equal(sameTrainerSlugs(["a", "b", "c"], ["c", "a", "b"]), true);
});

test("reorder refuses a trainer who is not on the hall", () => {
  assert.equal(sameTrainerSlugs(["a", "b"], ["a", "c"]), false);
  assert.equal(sameTrainerSlugs(["a", "b"], ["a"]), false);
});
