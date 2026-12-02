import assert from "node:assert/strict";
import test from "node:test";

import {
  HOME_REVIEW_PICKS,
  type HomeReviewCandidate,
  homeReviewAuthorOk,
  pickHomeReviews,
} from "./home-reviews";

function row(patch: Partial<HomeReviewCandidate> & Pick<HomeReviewCandidate, "id" | "trainerSlug" | "authorName">): HomeReviewCandidate {
  return {
    rating: 5,
    body: "Занимаюсь уже полгода, техника стала понятнее, и на тренировку иду без страха. Тренер объясняет спокойно и следит за каждым движением, поэтому результат видно и мне, и тем, кто рядом.",
    avatarPath: "",
    trainerName: "Тренер",
    sport: "Бокс",
    photo: "/trainers/photo.jpg",
    ...patch,
  };
}

test("a phone mask and an empty stand-in are not homepage names", () => {
  assert.equal(homeReviewAuthorOk("Ольга Ч."), true);
  assert.equal(homeReviewAuthorOk("+37529.....51"), false);
  assert.equal(homeReviewAuthorOk("No N."), false);
  assert.equal(homeReviewAuthorOk("А"), false);
});

test("the homepage keeps one bright review from each pinned trainer", () => {
  const rows = HOME_REVIEW_PICKS.flatMap((pick, index) => [
    row({
      id: `long-${index}`,
      trainerSlug: pick.slug,
      authorName: "Другой Автор",
      body: "Очень длинный запасной отзыв. ".repeat(40),
    }),
    row({
      id: `pin-${index}`,
      trainerSlug: pick.slug,
      authorName: pick.author,
      body: `Именной отзыв ${pick.author} о занятиях, который и должен стоять на главной, потому что он конкретный и живой.`,
    }),
  ]);
  rows.push(
    row({
      id: "phone",
      trainerSlug: "askuzm",
      authorName: "+37529.....99",
      body: "Телефон не должен вытеснить имя. ".repeat(20),
    }),
    row({
      id: "unlisted",
      trainerSlug: "embatron",
      authorName: "Скрытый",
      body: "Этот тренер на главную не попадает. ".repeat(12),
    }),
  );

  const cards = pickHomeReviews(rows);
  assert.equal(cards.length, 10);
  assert.deepEqual(
    cards.map((card) => card.trainerSlug),
    HOME_REVIEW_PICKS.map((pick) => pick.slug),
  );
  assert.deepEqual(
    cards.map((card) => card.author),
    HOME_REVIEW_PICKS.map((pick) => pick.author),
  );
  assert.equal(new Set(cards.map((card) => card.trainerSlug)).size, 10);
});

test("a missing pin is replaced by another trainer, still one quote each", () => {
  const rows = [
    row({ id: "a", trainerSlug: "yurius_trainer", authorName: "Ольга Ч." }),
    row({ id: "spare", trainerSlug: "levsha_team", authorName: "Юлия Б.", sport: "Тайский бокс" }),
  ];
  const cards = pickHomeReviews(rows, 2);
  assert.deepEqual(
    cards.map((card) => card.trainerSlug),
    ["yurius_trainer", "levsha_team"],
  );
  assert.equal(cards[1]?.sport, "Тайский бокс");
  assert.equal(cards[0]?.photo, "/trainers/photo.jpg");
});
