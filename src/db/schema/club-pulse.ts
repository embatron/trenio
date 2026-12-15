import { date, index, pgTable, primaryKey, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

import { catalogProfiles } from "./catalog-profiles";
import { users } from "./users";

/** One arrival on a published club page. A later open after a quiet half hour is another row. */
export const clubProfileViews = pgTable(
  "club_profile_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => catalogProfiles.id, { onDelete: "cascade" }),
    visitorId: varchar("visitor_id", { length: 36 }).notNull(),
    day: date("day").notNull(),
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
    source: varchar("source", { length: 16 }),
  },
  (table) => [
    index("club_profile_views_profile_day_idx").on(table.profileId, table.day),
    index("club_profile_views_visitor_seen_idx").on(table.profileId, table.visitorId, table.seenAt),
  ],
);

/** One visitor seeing a published club card in the catalog on one Europe/Minsk day. */
export const clubCardImpressions = pgTable(
  "club_card_impressions",
  {
    profileId: uuid("profile_id")
      .notNull()
      .references(() => catalogProfiles.id, { onDelete: "cascade" }),
    visitorId: varchar("visitor_id", { length: 36 }).notNull(),
    day: date("day").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.profileId, table.visitorId, table.day] }),
    index("club_card_impressions_profile_day_idx").on(table.profileId, table.day),
  ],
);

/** One click on a published club's phone, Instagram, Telegram, site, mail, or message. */
export const clubContactClicks = pgTable(
  "club_contact_clicks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => catalogProfiles.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 16 }).notNull(),
    visitorId: varchar("visitor_id", { length: 36 }).notNull(),
    day: date("day").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("club_contact_clicks_profile_kind_day_idx").on(table.profileId, table.kind, table.day),
    index("club_contact_clicks_lookup_idx").on(table.profileId, table.visitorId, table.kind, table.createdAt),
  ],
);

/** One account liking one published club. A second tap deletes the row. */
export const clubAccountLikes = pgTable(
  "club_account_likes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => catalogProfiles.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("club_account_likes_actor_profile_unique").on(table.actorUserId, table.profileId),
    index("club_account_likes_profile_idx").on(table.profileId),
  ],
);
