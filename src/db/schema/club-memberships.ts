import { index, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

import { catalogProfiles } from "./catalog-profiles";
import { users } from "./users";

export const clubMembershipRoleEnum = pgEnum("club_membership_role", [
  "owner",
  "manager",
  "editor",
]);
export const clubMembershipStatusEnum = pgEnum("club_membership_status", [
  "active",
  "invited",
  "revoked",
]);

/** Access to one club, not ownership of a trainer and not a global platform role. */
export const clubMemberships = pgTable(
  "club_memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => catalogProfiles.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: clubMembershipRoleEnum("role").notNull().default("owner"),
    status: clubMembershipStatusEnum("status").notNull().default("active"),
    invitedById: uuid("invited_by_id").references(() => users.id, { onDelete: "set null" }),
    /** Copyable invite. Empty after the admin accepts or the owner revokes. */
    inviteToken: varchar("invite_token", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("club_memberships_profile_user_unique").on(table.profileId, table.userId),
    uniqueIndex("club_memberships_invite_token_unique").on(table.inviteToken),
    index("club_memberships_user_status_idx").on(table.userId, table.status),
    index("club_memberships_profile_status_idx").on(table.profileId, table.status),
  ],
);

export type ClubMembership = typeof clubMemberships.$inferSelect;
export type ClubMembershipRole = ClubMembership["role"];
