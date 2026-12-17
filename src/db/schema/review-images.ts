import { index, integer, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

import { users } from "./users";

/** A photo attached to a club or trainer review. `review_id` stays empty until the review is saved. */
export const reviewImages = pgTable(
  "review_images",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reviewKind: varchar("review_kind", { length: 16 }).notNull().default(""),
    reviewId: uuid("review_id"),
    ext: varchar("ext", { length: 8 }).notNull(),
    byteSize: integer("byte_size").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("review_images_review_idx").on(table.reviewKind, table.reviewId),
    index("review_images_user_idx").on(table.userId),
  ],
);
