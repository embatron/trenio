import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import type { TrainerSportRecord } from "./trainer-profiles";
import { catalogProfiles } from "./catalog-profiles";

export const CLUB_BRANCH_TYPES = [
  "club",
  "studio",
  "section",
  "gym",
  "school",
  "pool",
  "shared_space",
] as const;
export type ClubBranchType = (typeof CLUB_BRANCH_TYPES)[number];

/** A real location. Brand, programs and affiliations attach later without mixing them into the trainer card. */
export const clubBranches = pgTable("club_branches", {
  profileId: uuid("profile_id")
    .primaryKey()
    .references(() => catalogProfiles.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 160 }).notNull(),
  type: varchar("type", { length: 24 }).notNull().default("club"),
  brandName: varchar("brand_name", { length: 160 }).notNull().default(""),
  about: text("about").notNull().default(""),
  district: varchar("district", { length: 120 }).notNull().default(""),
  address: varchar("address", { length: 240 }).notNull().default(""),
  addressLat: doublePrecision("address_lat"),
  addressLng: doublePrecision("address_lng"),
  geocodeStatus: text("geocode_status"),
  onlineOnly: boolean("online_only").notNull().default(false),
  sports: jsonb("sports").$type<TrainerSportRecord[]>().notNull().default([]),
  audiences: jsonb("audiences").$type<Array<"adult" | "teen" | "kid">>().notNull().default([]),
  formats: jsonb("formats").$type<Array<"individual" | "group">>().notNull().default([]),
  amenities: jsonb("amenities").$type<string[]>().notNull().default([]),
  hours: text("hours").notNull().default(""),
  priceFrom: integer("price_from"),
  priceLabel: varchar("price_label", { length: 160 }).notNull().default("разовое занятие"),
  photos: jsonb("photos").$type<string[]>().notNull().default([]),
  logoPath: varchar("logo_path", { length: 300 }).notNull().default(""),
  createdSource: varchar("created_source", { length: 16 }).notNull().default("self"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ClubBranch = typeof clubBranches.$inferSelect;
export type NewClubBranch = typeof clubBranches.$inferInsert;
