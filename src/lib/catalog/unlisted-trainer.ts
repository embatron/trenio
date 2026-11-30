import { sql, type SQL } from "drizzle-orm";
import type { AnyColumn } from "drizzle-orm";

/**
 * The project lead. One trainer account. The direct page can be published.
 * Catalog cards, counters, the map, the sitemap, and staff trainer lists
 * still leave it out.
 */
export const UNLISTED_TRAINER_SLUG = "embatron";
export const UNLISTED_TRAINER_EMAIL = "embatron@gmail.com";

export function isUnlistedTrainer(slug: string | null | undefined): boolean {
  return (slug ?? "").trim().toLowerCase() === UNLISTED_TRAINER_SLUG;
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
