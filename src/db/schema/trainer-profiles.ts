import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  index,
} from "drizzle-orm/pg-core";

import { users } from "./users";
import { catalogProfiles } from "./catalog-profiles";

export const trainerProfileStatusEnum = pgEnum("trainer_profile_status", [
  "draft",
  "published",
  "hidden",
  "archived",
  "declined",
]);

export const trainerClaimStatusEnum = pgEnum("trainer_claim_status", [
  "unclaimed",
  "claimed",
  "disputed",
]);

export const trainerCreatedSourceEnum = pgEnum("trainer_created_source", [
  "self",
  "branch_created",
  "admin_created",
  "import",
]);

export type TrainerSportRecord = {
  slug: string;
  parentSlug: string;
  label: string;
  evidence?: string;
};

export type TrainerPinnedPost = {
  url: string;
  caption: string;
};

export const trainerProfiles = pgTable(
  "trainer_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    catalogProfileId: uuid("catalog_profile_id").references(() => catalogProfiles.id, {
      onDelete: "restrict",
    }),
    slug: varchar("slug", { length: 30 }).notNull(),
    instagramHandle: varchar("instagram_handle", { length: 30 }).notNull(),
    sourceUrl: varchar("source_url", { length: 300 }).notNull(),
    status: trainerProfileStatusEnum("status").notNull().default("draft"),
    /** Staff mark. Turns on when the owner confirms a mailbox or a Belarus mobile. */
    verified: boolean("verified").notNull().default(false),
    /** Set when the owner agrees to publish while the account is still unconfirmed. Staff publish from this. */
    publishRequestedAt: timestamp("publish_requested_at", { withTimezone: true }),
    /** Leftover mark from when a staff publish stayed on «Непонятные». Publishing clears it. */
    unclearHold: boolean("unclear_hold").notNull().default(false),
    /** Status to put back when a deleted owner restores the account. */
    heldStatus: varchar("held_status", { length: 16 }),
    /** Club-created card hold. The row stays six months, then it is removed. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    claimStatus: trainerClaimStatusEnum("claim_status").notNull().default("unclaimed"),
    createdSource: trainerCreatedSourceEnum("created_source").notNull().default("import"),
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    firstName: varchar("first_name", { length: 100 }).notNull().default(""),
    lastName: varchar("last_name", { length: 100 }).notNull().default(""),
    fullName: varchar("full_name", { length: 200 }).notNull().default(""),
    /** `male` or `female` from the Instagram import. Empty when the name is ambiguous. Staff-only. */
    gender: varchar("gender", { length: 8 }).notNull().default(""),
    headline: varchar("headline", { length: 200 }).notNull().default(""),
    /** Text shown on the public profile. */
    bio: text("bio").notNull().default(""),
    /** Verbatim Instagram bio from the import. */
    sourceBio: text("source_bio").notNull().default(""),
    about: jsonb("about").$type<string[]>().notNull().default([]),
    pinnedPosts: jsonb("pinned_posts").$type<TrainerPinnedPost[]>().notNull().default([]),
    sports: jsonb("sports").$type<TrainerSportRecord[]>().notNull().default([]),
    primarySport: jsonb("primary_sport").$type<TrainerSportRecord | null>(),
    audiences: jsonb("audiences").$type<Array<"adult" | "teen" | "kid">>().notNull().default([]),
    formats: jsonb("formats").$type<Array<"individual" | "group" | "online" | "offline">>().notNull().default([]),
    city: varchar("city", { length: 120 }).notNull().default(""),
    citySlug: varchar("city_slug", { length: 18 }).notNull().default(""),
    district: varchar("district", { length: 120 }).notNull().default(""),
    /** Up to three Belarus places: city, district, street, coordinates. */
    trainingPlaces: jsonb("training_places")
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
    /** First training place, kept for the coordinate index. */
    address: text("address"),
    addressLat: doublePrecision("address_lat"),
    addressLng: doublePrecision("address_lng"),
    /** `ok` | `not_found` | `pending`. Null when the address itself is empty. */
    geocodeStatus: text("geocode_status"),
    priceFrom: integer("price_from"),
    languages: jsonb("languages").$type<string[]>().notNull().default([]),
    avatarPath: varchar("avatar_path", { length: 300 }).notNull().default(""),
    /** Up to 9 profile photos. The first one is `avatarPath`. */
    photos: jsonb("photos").$type<string[]>().notNull().default([]),
    /** Up to five certificates or diplomas. Each item is `{ path, caption }`. Older rows may still store a path string. */
    certificates: jsonb("certificates")
      .$type<Array<{ path: string; caption: string } | string>>()
      .notNull()
      .default([]),
    phone: varchar("phone", { length: 32 }).notNull().default(""),
    /** Same address as the owner's login email. Shown publicly only after that email is verified. */
    email: varchar("email", { length: 320 }).notNull().default(""),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    website: varchar("website", { length: 300 }).notNull().default(""),
    instagramUrl: varchar("instagram_url", { length: 300 }).notNull().default(""),
    telegram: varchar("telegram", { length: 300 }).notNull().default(""),
    /** Set when the trainer confirms this Telegram through the bot. Until then the public profile hides it. */
    telegramVerifiedAt: timestamp("telegram_verified_at", { withTimezone: true }),
    /** Public Threads profile, stored as https://www.threads.com/@handle. Empty until the trainer adds one. */
    threads: varchar("threads", { length: 300 }).notNull().default(""),
    /** Trainer turned «Не показывать на странице» on. The contact stays in the cabinet. */
    hidePhone: boolean("hide_phone").notNull().default(false),
    hideInstagram: boolean("hide_instagram").notNull().default(false),
    hideTelegram: boolean("hide_telegram").notNull().default(false),
    hideEmail: boolean("hide_email").notNull().default(false),
    hideThreads: boolean("hide_threads").notNull().default(false),
    experienceYears: integer("experience_years").notNull().default(0),
    /** Secret segment of the invite link. Kept so the same link can be sent later. */
    claimToken: varchar("claim_token", { length: 64 }).notNull(),
    /** Unique path, `/trainers/claim/{claimToken}`. Full URL is `APP_URL` plus this path. */
    claimPath: varchar("claim_path", { length: 96 }).notNull(),
    /** One-time URL that shows this profile as a visitor would see it. Cleared on first open. */
    previewToken: varchar("preview_token", { length: 64 }),
    /** One-time URL that opens the profile editor. Cleared on first open. */
    editToken: varchar("edit_token", { length: 64 }),
    /** Set when the first Instagram message is sent. Stays after the profile is published. */
    outreachSentAt: timestamp("outreach_sent_at", { withTimezone: true }),
    /** Set when staff copies the short link. Stays after the profile is published. */
    inviteSentAt: timestamp("invite_sent_at", { withTimezone: true }),
    /** First time someone opened the short link `/hi/{code}`. Stays after later visits. */
    doorEnteredAt: timestamp("door_entered_at", { withTimezone: true }),
    /** Latest human open of that same link. Moves forward on every later visit. */
    doorSeenAt: timestamp("door_seen_at", { withTimezone: true }),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    /** Set when the trainer accepts the public offer while claiming the profile. */
    offerAcceptedAt: timestamp("offer_accepted_at", { withTimezone: true }),
    privacyAcceptedAt: timestamp("privacy_accepted_at", { withTimezone: true }),
    offerVersion: varchar("offer_version", { length: 32 }).notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("trainer_profiles_slug_unique").on(table.slug),
    uniqueIndex("trainer_profiles_catalog_profile_unique").on(table.catalogProfileId),
    uniqueIndex("trainer_profiles_instagram_handle_unique").on(table.instagramHandle),
    uniqueIndex("trainer_profiles_claim_token_unique").on(table.claimToken),
    uniqueIndex("trainer_profiles_claim_path_unique").on(table.claimPath),
    uniqueIndex("trainer_profiles_preview_token_unique").on(table.previewToken),
    uniqueIndex("trainer_profiles_edit_token_unique").on(table.editToken),
    index("trainer_profiles_status_idx").on(table.status),
    index("trainer_profiles_claim_status_idx").on(table.claimStatus),
    index("trainer_profiles_city_slug_idx").on(table.citySlug),
    index("trainer_profiles_owner_user_id_idx").on(table.ownerUserId),
    index("trainer_profiles_address_coords_idx").on(table.addressLat, table.addressLng),
    index("trainer_profiles_deleted_at_idx").on(table.deletedAt),
  ],
);

export type TrainerProfile = typeof trainerProfiles.$inferSelect;
export type NewTrainerProfile = typeof trainerProfiles.$inferInsert;
