import assert from "node:assert/strict";
import test from "node:test";

import { clubOpenFace, clubSlugFromPath, clubWorkspaceLeaf, clubWorkspacePages } from "./workspace";

test("an open club menu is the card", () => {
  assert.deepEqual(clubWorkspacePages(), ["card"]);
});

test("the open club face names the club and its address", () => {
  assert.deepEqual(clubOpenFace({ name: "Зал единоборств BronxGym — копия", city: "Минск", address: "улица Немига, 3" }), {
    name: "Зал единоборств BronxGym — копия",
    place: "Минск, улица Немига, 3",
  });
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
  assert.equal(clubSlugFromPath("/me/clubs/bronx.gym_minsk", "/me/clubs"), "bronx.gym_minsk");
  assert.equal(clubSlugFromPath("/me/clubs/bronxgym-minsk-", "/me/clubs"), "bronxgym-minsk-");
  assert.equal(clubSlugFromPath("/admin/clubs", "/admin/clubs"), "");
  assert.equal(clubSlugFromPath("/me/clubs/new", "/me/clubs"), "");
  assert.equal(clubSlugFromPath("/admin/clubs/new", "/admin/clubs"), "");
});
