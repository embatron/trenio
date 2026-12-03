import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const CATALOG_PROFILE_KINDS = ["trainer", "club_branch"] as const;
export const CATALOG_PROFILE_STATUSES = [
  "draft",
  "published",
  "hidden",
  "archived",
  "declined",
] as const;

export type CatalogProfileKind = (typeof CATALOG_PROFILE_KINDS)[number];
export type CatalogProfileStatus = (typeof CATALOG_PROFILE_STATUSES)[number];

/** Stable identity shared by people and locations. New relations point here, never to a slug. */
export const catalogProfiles = pgTable(
  "catalog_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: varchar("kind", { length: 24 }).notNull(),
    slug: varchar("slug", { length: 80 }).notNull(),
    status: varchar("status", { length: 16 }).notNull().default("draft"),
    city: varchar("city", { length: 120 }).notNull().default(""),
    citySlug: varchar("city_slug", { length: 18 }).notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("catalog_profiles_slug_unique").on(table.slug),
    index("catalog_profiles_kind_status_idx").on(table.kind, table.status),
    index("catalog_profiles_city_slug_idx").on(table.citySlug),
    index("catalog_profiles_status_idx").on(table.status),
    check("catalog_profiles_kind_check", sql`${table.kind} IN ('trainer', 'club_branch')`),
    check(
      "catalog_profiles_status_check",
      sql`${table.status} IN ('draft', 'published', 'hidden', 'archived', 'declined')`,
    ),
  ],
);

export type CatalogProfile = typeof catalogProfiles.$inferSelect;
export type NewCatalogProfile = typeof catalogProfiles.$inferInsert;
