import { index, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

import { users } from "./users";

export const accountNoticeKindEnum = pgEnum("account_notice_kind", [
  "message",
  "blog_mention",
  "comment_mention",
  "blog_comment",
  "blog_decision",
  "review",
  "card",
  "like",
]);

/** One row is one header notice. Install with `npm run notices:install`. */
export const accountNotices = pgTable(
  "account_notices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: accountNoticeKindEnum("kind").notNull(),
    /** Stable identity: one conversation, or one article/comment plus nick. */
    dedupeKey: varchar("dedupe_key", { length: 180 }).notNull(),
    title: varchar("title", { length: 180 }).notNull(),
    detail: varchar("detail", { length: 240 }).notNull().default(""),
    href: varchar("href", { length: 300 }).notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("account_notices_dedupe_idx").on(table.userId, table.dedupeKey),
    index("account_notices_user_idx").on(table.userId, table.updatedAt),
  ],
);
