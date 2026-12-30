import assert from "node:assert/strict";
import test from "node:test";

import { welcomeIsOpen } from "./welcome-open.ts";

test("a new application stays open when there is no card or the card is a draft", () => {
  assert.equal(welcomeIsOpen({ staffStatus: "new", trainerStatus: null }), true);
  assert.equal(welcomeIsOpen({ staffStatus: "new", trainerStatus: "draft" }), true);
});

test("a card that already left draft leaves the open applications tab", () => {
  assert.equal(welcomeIsOpen({ staffStatus: "new", trainerStatus: "published" }), false);
  assert.equal(welcomeIsOpen({ staffStatus: "new", trainerStatus: "hidden" }), false);
  assert.equal(welcomeIsOpen({ staffStatus: "new", trainerStatus: "archived" }), false);
  assert.equal(welcomeIsOpen({ staffStatus: "new", trainerStatus: "declined" }), false);
});

test("a staff decision closes the application even when the card is still a draft", () => {
  assert.equal(welcomeIsOpen({ staffStatus: "done", trainerStatus: "draft" }), false);
  assert.equal(welcomeIsOpen({ staffStatus: "rejected", trainerStatus: null }), false);
});
