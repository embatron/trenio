import assert from "node:assert/strict";
import test from "node:test";

import { clubSlugFromPath, clubWorkspaceLeaf, clubWorkspacePages } from "./workspace";

test("an editor fills the club and reads the books, and does not lead trainers", () => {
  assert.deepEqual(clubWorkspacePages("editor"), ["card", "finance"]);
  assert.deepEqual(clubWorkspacePages("owner"), ["card", "trainers", "finance"]);
  assert.deepEqual(clubWorkspacePages("manager"), ["card", "trainers", "finance"]);
  assert.deepEqual(clubWorkspacePages("staff"), ["card", "trainers", "finance"]);
});

test("a trainer card stays on the trainers place", () => {
  assert.equal(clubWorkspaceLeaf("/me/clubs/bronx/trainers"), "trainers");
  assert.equal(clubWorkspaceLeaf("/me/clubs/bronx/trainers/new"), "trainers");
  assert.equal(clubWorkspaceLeaf("/admin/clubs/bronx/trainers/mark-probnyi-minsk"), "trainers");
  assert.equal(clubWorkspaceLeaf("/me/clubs/bronx/finance"), "finance");
  assert.equal(clubWorkspaceLeaf("/me/clubs/bronx"), "card");
});

test("the club list is not a club", () => {
  assert.equal(clubSlugFromPath("/me/clubs", "/me/clubs"), "");
  assert.equal(clubSlugFromPath("/me/clubs/", "/me/clubs"), "");
  assert.equal(clubSlugFromPath("/me/clubs/bronxgym-minsk-c858ba9e/finance", "/me/clubs"), "bronxgym-minsk-c858ba9e");
  assert.equal(clubSlugFromPath("/admin/clubs", "/admin/clubs"), "");
});
