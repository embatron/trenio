import { index, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { trainerProfiles } from "./trainer-profiles";
import { users } from "./users";

/** The latest open of a published trainer by a signed-in user. This is not a visit statistic. */
export const viewerTrainerOpens = pgTable(
  "viewer_trainer_opens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => trainerProfiles.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("viewer_trainer_opens_user_profile_idx").on(table.userId, table.profileId),
    index("viewer_trainer_opens_user_seen_idx").on(table.userId, table.seenAt),
  ],
);
