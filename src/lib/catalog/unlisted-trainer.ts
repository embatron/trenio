import { sql, type SQL } from "drizzle-orm";
import type { AnyColumn } from "drizzle-orm";

/**
 * The project lead. One trainer account. The direct page can be published.
 * Catalog cards, counters, the map, the sitemap, favorites, and staff
 * trainer lists and statistics still leave it out. The page itself has
 * the message and the contacts, and no reviews, likes, bookmark, share,
 * or training place. The blog is the same as every other trainer: the
 * cabinet, a published article, the author page, and «Мои статьи» on the
 * profile. Mention suggestions still skip the card. The message button
 * on this page says «Написать». Every other trainer keeps «Написать тренеру».
 */
export const UNLISTED_TRAINER_SLUG = "embatron";
export const UNLISTED_TRAINER_EMAIL = "embatron@gmail.com";

export function isUnlistedTrainer(slug: string | null | undefined): boolean {
  return (slug ?? "").trim().toLowerCase() === UNLISTED_TRAINER_SLUG;
}

/** The profile message button. This account is the only short label. */
export function profileDirectLabel(slug: string | null | undefined): string {
  return isUnlistedTrainer(slug) ? "Написать" : "Написать тренеру";
}

export function isUnlistedAccount(email: string | null | undefined): boolean {
  return (email ?? "").trim().toLowerCase() === UNLISTED_TRAINER_EMAIL;
}

/** Drop the unlisted card from a list or a count. */
export function listedTrainer(column: AnyColumn): SQL {
  return sql`${column} <> ${UNLISTED_TRAINER_SLUG}`;
}

/** The direct page keeps the status the trainer chose. Lists use `listedTrainer`. */
export function unlistedPageStatus<T extends string>(_slug: string | null | undefined, next: T): T {
  return next;
}
