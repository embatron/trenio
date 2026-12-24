import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

import { clubBranches } from "./club-branches";
import { trainerProfiles } from "./trainer-profiles";

export const TRAINER_BRANCH_LINK_STATUSES = ["pending", "active", "inactive", "archived", "rejected"] as const;
export const TRAINER_BRANCH_LINK_SOURCES = ["trainer_added", "branch_added", "admin_added"] as const;

export type TrainerBranchLinkStatus = (typeof TRAINER_BRANCH_LINK_STATUSES)[number];
export type TrainerBranchLinkSource = (typeof TRAINER_BRANCH_LINK_SOURCES)[number];

/** A trainer listed on one club. The club does not own the trainer profile. */
export const trainerBranchLinks = pgTable(
  "trainer_branch_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerProfileId: uuid("trainer_profile_id")
      .notNull()
      .references(() => trainerProfiles.id, { onDelete: "cascade" }),
    clubBranchId: uuid("club_branch_id")
      .notNull()
      .references(() => clubBranches.profileId, { onDelete: "cascade" }),
    status: varchar("status", { length: 16 }).notNull().default("active"),
    source: varchar("source", { length: 16 }).notNull().default("branch_added"),
    isPrimary: boolean("is_primary").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("trainer_branch_links_pair_unique").on(table.trainerProfileId, table.clubBranchId),
    index("trainer_branch_links_club_status_idx").on(table.clubBranchId, table.status),
    index("trainer_branch_links_club_sort_idx").on(table.clubBranchId, table.sortOrder),
    check(
      "trainer_branch_links_status_check",
      sql`${table.status} IN ('pending', 'active', 'inactive', 'archived', 'rejected')`,
    ),
    check(
      "trainer_branch_links_source_check",
      sql`${table.source} IN ('trainer_added', 'branch_added', 'admin_added')`,
    ),
  ],
);

export type TrainerBranchLink = typeof trainerBranchLinks.$inferSelect;
