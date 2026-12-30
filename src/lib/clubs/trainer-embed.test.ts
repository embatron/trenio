import assert from "node:assert/strict";
import test from "node:test";

import { isTrainerEmbedMessage, trainerEmbedTarget, TRAINER_EMBED_MSG } from "./trainer-embed";

const origin = "http://trenio.local";

test("a club link, a trainer link, and a catalog link take different embed actions", () => {
  assert.deepEqual(trainerEmbedTarget("/clubs/bronxgym_pushkina", origin), {
    kind: "club",
    slug: "bronxgym_pushkina",
    path: "/clubs/bronxgym_pushkina",
  });
  assert.deepEqual(trainerEmbedTarget("/trainers/lesha_chizh_?src=catalog&embed=1", origin), {
    kind: "trainer",
    slug: "lesha_chizh_",
    path: "/trainers/lesha_chizh_?embed=1&src=catalog",
  });
  assert.deepEqual(trainerEmbedTarget("/city/minsk/tajskij-boks", origin), {
    kind: "leave",
    path: "/city/minsk/tajskij-boks",
  });
  assert.deepEqual(trainerEmbedTarget("#reviews", origin), { kind: "hash" });
  assert.deepEqual(
    trainerEmbedTarget("https://www.instagram.com/hdv.muaythai.kids_coach/", origin),
    {
      kind: "external",
    },
  );
  assert.deepEqual(trainerEmbedTarget("tel:+375295523671", origin), { kind: "external" });
});

test("the embed message accepts close and a trainer slug", () => {
  assert.equal(isTrainerEmbedMessage({ source: TRAINER_EMBED_MSG, action: "close" }), true);
  assert.equal(
    isTrainerEmbedMessage({ source: TRAINER_EMBED_MSG, action: "trainer", slug: "lesha_chizh_" }),
    true,
  );
  assert.equal(
    isTrainerEmbedMessage({ source: TRAINER_EMBED_MSG, action: "trainer", slug: "../x" }),
    false,
  );
});
