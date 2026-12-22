import assert from "node:assert/strict";
import test from "node:test";

import { canProposeClubLink, clubLinkHeadline, clubLinkYours, clubMayOfferLink } from "./club-link";

test("a club asks only a published independent trainer who has an account", () => {
  assert.equal(canProposeClubLink("self", "published", "user-1"), true);
  assert.equal(canProposeClubLink("import", "published", "user-1"), true);
  assert.equal(canProposeClubLink("admin_created", "published", "user-1"), true);
  assert.equal(canProposeClubLink("branch_created", "published", "user-1"), false);
  assert.equal(canProposeClubLink("self", "draft", "user-1"), false);
  assert.equal(canProposeClubLink("self", "published", null), false);
});

test("only the club side of a trainer-club dialog may send the request", () => {
  const open = {
    actorManagesClub: true,
    actorIsClubSide: true,
    createdSource: "import",
    status: "published",
    ownerUserId: "trainer-1",
    actorId: "club-1",
  };
  assert.equal(clubMayOfferLink(open), true);
  assert.equal(clubMayOfferLink({ ...open, actorIsClubSide: false }), false);
  assert.equal(clubMayOfferLink({ ...open, actorManagesClub: false }), false);
  assert.equal(clubMayOfferLink({ ...open, createdSource: "branch_created" }), false);
  assert.equal(clubMayOfferLink({ ...open, ownerUserId: "club-1" }), false);
});

test("the trainer sees the request, and the club waits", () => {
  assert.equal(clubLinkHeadline("open", true), "Клуб просит указать вас как своего тренера");
  assert.equal(clubLinkHeadline("open", false), "Ждём ответа тренера");
  assert.equal(clubLinkHeadline("confirmed", false), "Тренер указан на странице клуба");
  assert.equal(clubLinkHeadline("declined", true), "Привязка отклонена");
});

test("only the trainer who owns the card answers an open link request", () => {
  assert.equal(clubLinkYours("open", "trainer-1", "trainer-1"), true);
  assert.equal(clubLinkYours("open", "club-1", "trainer-1"), false);
  assert.equal(clubLinkYours("confirmed", "trainer-1", "trainer-1"), false);
  assert.equal(clubLinkYours("open", "trainer-1", null), false);
});
