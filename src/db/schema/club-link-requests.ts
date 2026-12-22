import { sql } from "drizzle-orm";
import { bigint, check, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { clubBranches } from "./club-branches";
import { conversations } from "./messages";
import { messages } from "./messages";
import { trainerProfiles } from "./trainer-profiles";
import { users } from "./users";

/** One side asking the other to put an independent trainer on the club page. The other side answers in the dialog. */
export const clubLinkRequests = pgTable(
  "club_link_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    messageId: bigint("message_id", { mode: "number" })
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    clubBranchId: uuid("club_branch_id")
      .notNull()
      .references(() => clubBranches.profileId, { onDelete: "cascade" }),
    trainerProfileId: uuid("trainer_profile_id")
      .notNull()
      .references(() => trainerProfiles.id, { onDelete: "cascade" }),
    proposerId: uuid("proposer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("club_link_requests_message_unique").on(table.messageId),
    uniqueIndex("club_link_requests_one_open")
      .on(table.clubBranchId, table.trainerProfileId)
      .where(sql`${table.status} = 'open'`),
    index("club_link_requests_conversation_idx").on(table.conversationId, table.updatedAt.desc()),
    check("club_link_requests_status", sql`${table.status} in ('open', 'confirmed', 'declined')`),
  ],
);

export type ClubLinkRequest = typeof clubLinkRequests.$inferSelect;
