import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

import { users } from "./users";
import { reviewStatusEnum } from "./trainer-reviews";

export type ClubReviewMessage = {
  role: "club" | "author";
  body: string;
  at: string;
};

/** One visitor review of a club page. The public rules match a trainer review. */
export const clubReviews = pgTable(
  "club_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clubSlug: varchar("club_slug", { length: 80 }).notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    authorName: varchar("author_name", { length: 120 }).notNull(),
    rating: integer("rating").notNull(),
    body: text("body").notNull(),
    status: reviewStatusEnum("status").notNull().default("published"),
    moderationNote: text("moderation_note"),
    reply: text("reply"),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    messages: jsonb("messages").$type<ClubReviewMessage[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("club_reviews_slug_user_unique").on(table.clubSlug, table.userId),
    index("club_reviews_slug_idx").on(table.clubSlug, table.createdAt),
  ],
);
