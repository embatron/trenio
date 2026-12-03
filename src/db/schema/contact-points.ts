import { pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

import { catalogProfiles } from "./catalog-profiles";

export const contactPointKindEnum = pgEnum("contact_point_kind", [
  "phone",
  "telegram",
  "instagram",
  "website",
  "email",
]);
export const contactPointPurposeEnum = pgEnum("contact_point_purpose", [
  "public",
  "representative",
  "booking",
]);
export const contactPointVisibilityEnum = pgEnum("contact_point_visibility", ["public", "hidden"]);

/** One contact belongs to a catalog profile. Verification applies to the channel, not to the whole business. */
export const contactPoints = pgTable(
  "contact_points",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => catalogProfiles.id, { onDelete: "cascade" }),
    kind: contactPointKindEnum("kind").notNull(),
    value: varchar("value", { length: 320 }).notNull(),
    purpose: contactPointPurposeEnum("purpose").notNull().default("public"),
    visibility: contactPointVisibilityEnum("visibility").notNull().default("public"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("contact_points_profile_kind_value_unique").on(
      table.profileId,
      table.kind,
      table.value,
    ),
  ],
);

export type ContactPoint = typeof contactPoints.$inferSelect;
