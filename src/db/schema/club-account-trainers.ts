import { sql } from "drizzle-orm";
import { check, index, pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

import { trainerProfiles } from "./trainer-profiles";
import { users } from "./users";

export const CLUB_ACCOUNT_TRAINER_STATUSES = ["pending", "active", "archived", "rejected"] as const;
export const CLUB_ACCOUNT_TRAINER_SOURCES = ["trainer_added", "branch_added", "admin_added"] as const;

export type ClubAccountTrainerStatus = (typeof CLUB_ACCOUNT_TRAINER_STATUSES)[number];
export type ClubAccountTrainerSource = (typeof CLUB_ACCOUNT_TRAINER_SOURCES)[number];

/** Bind of a trainer to a club owner account. A hall pin is a separate trainer_branch_links row. */
export const clubAccountTrainers = pgTable(
  "club_account_trainers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    trainerProfileId: uuid("trainer_profile_id")
      .notNull()
      .references(() => trainerProfiles.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    source: varchar("source", { length: 16 }).notNull().default("branch_added"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("club_account_trainers_pair_unique").on(table.ownerUserId, table.trainerProfileId),
    index("club_account_trainers_owner_status_idx").on(table.ownerUserId, table.status),
    index("club_account_trainers_trainer_status_idx").on(table.trainerProfileId, table.status),
    check(
      "club_account_trainers_status_check",
      sql`${table.status} IN ('pending', 'active', 'archived', 'rejected')`,
    ),
    check(
      "club_account_trainers_source_check",
      sql`${table.source} IN ('trainer_added', 'branch_added', 'admin_added')`,
    ),
  ],
);

export type ClubAccountTrainer = typeof clubAccountTrainers.$inferSelect;
