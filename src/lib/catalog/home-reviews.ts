import { and, eq } from "drizzle-orm";
import { createServerFn } from "@tanstack/react-start";

import { getDb } from "@/db";
import { trainerProfiles, trainerReviews, users } from "@/db/schema";
import { reviewExcerpt, reviewTextLength } from "@/lib/catalog/review-html";
import { joinTrainerName } from "@/lib/catalog/trainer-name";
import { isUnlistedTrainer, listedTrainer } from "@/lib/catalog/unlisted-trainer";

/** How many quotes the homepage shows. One trainer, one quote. */
export const HOME_REVIEW_LIMIT = 10;

/** Visible length of a homepage quote. The rest stays on the trainer page. */
export const HOME_REVIEW_EXCERPT = 340;

/**
 * Bright published reviews, one author per trainer.
 * The order is the order of the cards. A missing row falls through
 * to another published review of that trainer, then to another trainer.
 */
export const HOME_REVIEW_PICKS: ReadonlyArray<{ slug: string; author: string }> = [
  { slug: "yurius_trainer", author: "Ольга Ч." },
  { slug: "sergey.the.champ", author: "Константин" },
  { slug: "kathrine_golenchiha", author: "Анастасия М." },
  { slug: "askuzm", author: "Kaminskaya I." },
  { slug: "lagutionok", author: "Виктория И." },
  { slug: "lesha_chizh_", author: "Илья Ш." },
  { slug: "kriss_krezz", author: "Юрий У." },
  { slug: "ar.boxing.by", author: "Юрий У." },
  { slug: "antipenko.training", author: "Eugene S." },
  { slug: "artembukonkin", author: "dasafilon" },
];

export type HomeReviewCandidate = {
  id: string;
  trainerSlug: string;
  authorName: string;
  rating: number;
  body: string;
  avatarPath: string;
  trainerName: string;
  sport: string;
  photo: string;
};

export type HomeReviewCard = {
  id: string;
  author: string;
  rating: number;
  text: string;
  photo: string;
  trainerSlug: string;
  trainerName: string;
  sport: string;
};

/** A phone mask or an empty stand-in is a poor name on the homepage. */
export function homeReviewAuthorOk(name: string) {
  const trimmed = name.trim();
  if (trimmed.length < 2) return false;
  if (trimmed === "No N.") return false;
  if (/^\+?\d/.test(trimmed)) return false;
  return true;
}

function readable(row: HomeReviewCandidate) {
  return row.rating >= 5 && homeReviewAuthorOk(row.authorName) && reviewTextLength(row.body) >= 140;
}

function bestOf(list: readonly HomeReviewCandidate[]) {
  return list
    .filter(readable)
    .sort((a, b) => reviewTextLength(b.body) - reviewTextLength(a.body))[0];
}

function toCard(row: HomeReviewCandidate): HomeReviewCard {
  return {
    id: row.id,
    author: row.authorName.trim(),
    rating: row.rating,
    text: reviewExcerpt(row.body, HOME_REVIEW_EXCERPT),
    photo: row.photo || row.avatarPath,
    trainerSlug: row.trainerSlug,
    trainerName: row.trainerName,
    sport: row.sport,
  };
}

/** Ten quotes, each from a different trainer. Pins win; the rest fill gaps. */
export function pickHomeReviews(
  rows: readonly HomeReviewCandidate[],
  limit = HOME_REVIEW_LIMIT,
): HomeReviewCard[] {
  const bySlug = new Map<string, HomeReviewCandidate[]>();
  for (const row of rows) {
    if (isUnlistedTrainer(row.trainerSlug)) continue;
    const list = bySlug.get(row.trainerSlug) ?? [];
    list.push(row);
    bySlug.set(row.trainerSlug, list);
  }

  const used = new Set<string>();
  const chosen: HomeReviewCandidate[] = [];

  function take(row: HomeReviewCandidate | undefined) {
    if (!row || used.has(row.trainerSlug)) return;
    if (reviewTextLength(row.body) < 10 || row.rating < 1) return;
    used.add(row.trainerSlug);
    chosen.push(row);
  }

  for (const pick of HOME_REVIEW_PICKS) {
    if (chosen.length >= limit) break;
    const list = bySlug.get(pick.slug) ?? [];
    const exact = list.find(
      (row) => row.authorName.trim() === pick.author && row.rating >= 4 && reviewTextLength(row.body) >= 10,
    );
    take(exact ?? bestOf(list));
  }

  if (chosen.length < limit) {
    const rest = [...bySlug.values()]
      .map((list) => bestOf(list))
      .filter((row): row is HomeReviewCandidate => Boolean(row))
      .sort((a, b) => reviewTextLength(b.body) - reviewTextLength(a.body));
    for (const row of rest) {
      take(row);
      if (chosen.length >= limit) break;
    }
  }

  return chosen.slice(0, limit).map(toCard);
}

export const listHomeReviewsFn = createServerFn({ method: "GET" }).handler(async (): Promise<HomeReviewCard[]> => {
  const rows = await getDb()
    .select({
      id: trainerReviews.id,
      trainerSlug: trainerReviews.trainerSlug,
      authorName: trainerReviews.authorName,
      rating: trainerReviews.rating,
      body: trainerReviews.body,
      avatarPath: users.avatarPath,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      sports: trainerProfiles.sports,
      photos: trainerProfiles.photos,
      trainerAvatar: trainerProfiles.avatarPath,
    })
    .from(trainerReviews)
    .innerJoin(trainerProfiles, eq(trainerProfiles.slug, trainerReviews.trainerSlug))
    .leftJoin(users, eq(users.id, trainerReviews.userId))
    .where(
      and(
        eq(trainerReviews.status, "published"),
        eq(trainerProfiles.status, "published"),
        listedTrainer(trainerReviews.trainerSlug),
      ),
    );

  return pickHomeReviews(
    rows.map((row) => ({
      id: row.id,
      trainerSlug: row.trainerSlug,
      authorName: row.authorName,
      rating: row.rating,
      body: row.body,
      avatarPath: row.avatarPath ?? "",
      trainerName: joinTrainerName(row.firstName, row.lastName),
      sport: row.sports[0]?.label ?? "",
      photo: (row.photos?.[0] || row.trainerAvatar || "").split("?")[0],
    })),
  );
});
