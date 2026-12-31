import assert from "node:assert/strict";
import test from "node:test";

import {
  canProposeClubLink,
  clubBindBlockReason,
  clubLinkAskedBy,
  clubLinkHeadline,
  clubLinkYours,
  clubMayOfferLink,
  trainerMayAskClub,
} from "./club-link";

test("a club asks only a published independent trainer who has an account", () => {
  assert.equal(canProposeClubLink("self", "published", "user-1"), true);
  assert.equal(canProposeClubLink("import", "published", "user-1"), true);
  assert.equal(canProposeClubLink("admin_created", "published", "user-1"), true);
  assert.equal(canProposeClubLink("branch_created", "published", "user-1"), false);
  assert.equal(canProposeClubLink("self", "draft", "user-1"), false);
  assert.equal(canProposeClubLink("self", "published", null), false);
});

test("an unowned card names the missing owner and the unconfirmed account", () => {
  assert.equal(
    clubBindBlockReason({
      createdSource: "import",
      status: "published",
      ownerUserId: null,
      accountReady: false,
    }),
    "У карточки нет владельца, и аккаунт не подтверждён: нет ни подтверждённой почты, ни телефона.",
  );
  assert.equal(
    clubBindBlockReason({
      createdSource: "self",
      status: "published",
      ownerUserId: "user-1",
      accountReady: false,
    }),
    "Аккаунт тренера не подтверждён: нет ни подтверждённой почты, ни телефона.",
  );
  assert.equal(
    clubBindBlockReason({
      createdSource: "self",
      status: "published",
      ownerUserId: "user-1",
      accountReady: true,
    }),
    "",
  );
});

test("only the club side of a trainer-club dialog may send the club request", () => {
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

test("only the trainer who owns the card may ask the club from their side", () => {
  const open = {
    actorOwnsTrainer: true,
    actorIsTrainerSide: true,
    createdSource: "import",
    status: "published",
    ownerUserId: "trainer-1",
    actorId: "trainer-1",
  };
  assert.equal(trainerMayAskClub(open), true);
  assert.equal(trainerMayAskClub({ ...open, actorIsTrainerSide: false }), false);
  assert.equal(trainerMayAskClub({ ...open, actorOwnsTrainer: false }), false);
  assert.equal(trainerMayAskClub({ ...open, createdSource: "branch_created" }), false);
  assert.equal(trainerMayAskClub({ ...open, status: "draft" }), false);
  assert.equal(trainerMayAskClub({ ...open, ownerUserId: "other" }), false);
});

test("the trainer sees the club request, and the club waits", () => {
  assert.equal(clubLinkHeadline("open", true), "Клуб предлагает привязку");
  assert.equal(clubLinkHeadline("open", false), "Ждём ответа тренера");
  assert.equal(clubLinkHeadline("confirmed", false), "Принято");
  assert.equal(clubLinkHeadline("declined", true), "Отклонено");
});

test("the club sees the trainer request, and the trainer waits", () => {
  assert.equal(clubLinkHeadline("open", true, "trainer"), "Тренер предлагает привязку к клубу");
  assert.equal(clubLinkHeadline("open", false, "trainer"), "Ждём ответа клуба");
  assert.equal(clubLinkAskedBy("trainer-1", "trainer-1"), "trainer");
  assert.equal(clubLinkAskedBy("club-1", "trainer-1"), "club");
});

test("only the trainer who owns the card answers a club request", () => {
  assert.equal(clubLinkYours("open", "trainer-1", "trainer-1"), true);
  assert.equal(clubLinkYours("open", "club-1", "trainer-1"), false);
  assert.equal(clubLinkYours("confirmed", "trainer-1", "trainer-1"), false);
  assert.equal(clubLinkYours("open", "trainer-1", null), false);
});

test("only a club manager answers a trainer request", () => {
  assert.equal(clubLinkYours("open", "club-1", "trainer-1", "trainer", true), true);
  assert.equal(clubLinkYours("open", "trainer-1", "trainer-1", "trainer", false), false);
  assert.equal(clubLinkYours("open", "trainer-1", "trainer-1", "trainer", true), false);
  assert.equal(clubLinkYours("confirmed", "club-1", "trainer-1", "trainer", true), false);
});
