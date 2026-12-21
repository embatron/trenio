import {
  boolean,
  doublePrecision,
  date,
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
  /** Short heading on the public plaque, such as «клуб единоборств». */
  headline: varchar("headline", { length: 160 }).notNull().default(""),
  /** Extra name on the plaque, such as «зал бокса». */
  alias: varchar("alias", { length: 80 }).notNull().default(""),
  /** Second line at the bottom of the plaque, a bit more about the classes. */
  sheetLine: varchar("sheet_line", { length: 240 }).notNull().default(""),
  type: varchar("type", { length: 24 }).notNull().default("club"),
  brandName: varchar("brand_name", { length: 160 }).notNull().default(""),
  about: text("about").notNull().default(""),
  district: varchar("district", { length: 120 }).notNull().default(""),
  address: varchar("address", { length: 240 }).notNull().default(""),
  addressLat: doublePrecision("address_lat"),
  addressLng: doublePrecision("address_lng"),
  geocodeStatus: text("geocode_status"),
  /** Up to three Belarus places. The first one is mirrored into the address columns. */
  places: jsonb("places")
    .$type<
      Array<{
        city: string;
        district: string;
        address: string;
        lat: number | null;
        lng: number | null;
        geocodeStatus: "ok" | "not_found" | "pending" | null;
      }>
    >()
    .notNull()
    .default([]),
  onlineOnly: boolean("online_only").notNull().default(false),
  sports: jsonb("sports").$type<TrainerSportRecord[]>().notNull().default([]),
  audiences: jsonb("audiences").$type<Array<"adult" | "teen" | "kid">>().notNull().default([]),
  formats: jsonb("formats").$type<Array<"individual" | "group">>().notNull().default([]),
  amenities: jsonb("amenities").$type<string[]>().notNull().default([]),
  hours: text("hours").notNull().default(""),
  priceFrom: integer("price_from"),
  priceLabel: varchar("price_label", { length: 160 }).notNull().default("разовое занятие"),
  /** Short public offers. The club writes them; the page only shows this list. */
  promotions: jsonb("promotions")
    .$type<Array<{ id: string; title: string; text: string; until: string; image: string }>>()
    .notNull()
    .default([]),
  /** Memberships and visit packs. Price and period stay text the club typed. */
  passes: jsonb("passes")
    .$type<Array<{ id: string; title: string; price: string; oldPrice?: string; period: string; note: string }>>()
    .notNull()
    .default([]),
  /** Group rows. Seven start times, Monday first. Empty means the page still builds the program. */
  groups: jsonb("groups")
    .$type<Array<{ id: string; title: string; starts: string[] }>>()
    .notNull()
    .default([]),
  /** Inclusive last paid day. Empty means the free plan. The status is this date, not a second flag. */
  promotionUntil: date("promotion_until"),
  /** Answers shown on the public page only while promotionUntil covers today. */
  questions: jsonb("questions")
    .$type<Array<{ id: string; question: string; answer: string }>>()
    .notNull()
    .default([]),
  /** Up to 30 public photos and videos. The first photo is the cover. A video object sets kind to video. */
  photos: jsonb("photos")
    .$type<Array<string | { path: string; caption: string; kind?: "video" }>>()
    .notNull()
    .default([]),
  logoPath: varchar("logo_path", { length: 300 }).notNull().default(""),
  createdSource: varchar("created_source", { length: 16 }).notNull().default("self"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ClubBranch = typeof clubBranches.$inferSelect;
export type NewClubBranch = typeof clubBranches.$inferInsert;
