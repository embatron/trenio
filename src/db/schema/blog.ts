import { sql } from "drizzle-orm";
import {
  bigint,
  date,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import type { BlogDocument } from "@/lib/blog/document";
import type { BlogWorkingCopy } from "@/lib/blog/submission";

import { catalogProfiles } from "./catalog-profiles";
import { messageReportStatusEnum } from "./messages";
import { trainerProfiles } from "./trainer-profiles";
import { users } from "./users";

export const blogPostStatusEnum = pgEnum("blog_post_status", [
  "draft",
  "pending",
  "published",
  "rejected",
  "hidden",
]);
export const blogVoteKindEnum = pgEnum("blog_vote_kind", ["useful", "like"]);
export const blogCommentStatusEnum = pgEnum("blog_comment_status", ["published", "hidden", "removed"]);
export const blogCommentVoteEnum = pgEnum("blog_comment_vote", ["up", "down"]);

export const blogPosts = pgTable(
  "blog_posts",
  {
    id: uuid("id").primaryKey(),
    trainerProfileId: uuid("trainer_profile_id").references(() => trainerProfiles.id, {
      onDelete: "cascade",
    }),
    /** Set when a club writes the article. A trainer article leaves this empty. */
    clubProfileId: uuid("club_profile_id").references(() => catalogProfiles.id, { onDelete: "cascade" }),
    authorUserId: uuid("author_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    categorySlug: varchar("category_slug", { length: 40 }).notNull().default(""),
    slug: varchar("slug", { length: 60 }).notNull().default(""),
    title: varchar("title", { length: 180 }).notNull().default(""),
    dek: text("dek").notNull().default(""),
    coverPath: varchar("cover_path", { length: 300 }).notNull().default(""),
    /** Visible center of the cover, `x y` in percent. `50 50` is the middle. */
    coverFocus: varchar("cover_focus", { length: 7 }).notNull().default("50 50"),
    body: jsonb("body").$type<BlogDocument>().notNull(),
    status: blogPostStatusEnum("status").notNull().default("draft"),
    moderationNote: text("moderation_note").notNull().default(""),
    /** Next version of a published article. Null means the live columns are the only text. */
    submission: jsonb("submission").$type<BlogWorkingCopy | null>(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("blog_posts_category_slug_live")
      .on(table.categorySlug, table.slug)
      .where(sql`slug <> '' AND status IN ('published', 'hidden')`),
    index("blog_posts_author_idx").on(table.authorUserId, table.updatedAt),
    check(
      "blog_posts_one_author",
      sql`(trainer_profile_id IS NOT NULL AND club_profile_id IS NULL) OR (trainer_profile_id IS NULL AND club_profile_id IS NOT NULL)`,
    ),
    index("blog_posts_public_idx").on(table.categorySlug, table.publishedAt),
  ],
);

export const blogVotes = pgTable(
  "blog_votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => blogPosts.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    visitorId: varchar("visitor_id", { length: 36 }),
    kind: blogVoteKindEnum("kind").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("blog_votes_user_idx")
      .on(table.postId, table.userId)
      .where(sql`user_id IS NOT NULL`),
    uniqueIndex("blog_votes_visitor_idx")
      .on(table.postId, table.visitorId)
      .where(sql`user_id IS NULL AND visitor_id IS NOT NULL`),
  ],
);

export const blogComments = pgTable(
  "blog_comments",
  {
    id: uuid("id").primaryKey(),
    postId: uuid("post_id")
      .notNull()
      .references(() => blogPosts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    authorName: varchar("author_name", { length: 120 }).notNull(),
    body: text("body").notNull(),
    /** jpg, png, webp, or gif. Empty when the comment has no photo. */
    imageExt: varchar("image_ext", { length: 8 }),
    parentId: uuid("parent_id"),
    status: blogCommentStatusEnum("status").notNull().default("published"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("blog_comments_post_idx").on(table.postId, table.createdAt)],
);

/** One account, one direction on a comment. The other direction replaces it. Install with `npm run blog:install`. */
export const blogCommentVotes = pgTable(
  "blog_comment_votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    commentId: uuid("comment_id")
      .notNull()
      .references(() => blogComments.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    direction: blogCommentVoteEnum("direction").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("blog_comment_votes_user_idx").on(table.commentId, table.userId)],
);

/** One account, one complaint on a comment. Staff read it with the conversation complaints. */
export const blogCommentReports = pgTable(
  "blog_comment_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    commentId: uuid("comment_id")
      .notNull()
      .references(() => blogComments.id, { onDelete: "cascade" }),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    comment: text("comment").notNull(),
    status: messageReportStatusEnum("status").notNull().default("new"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("blog_comment_reports_reporter_idx").on(table.commentId, table.reporterId),
    index("blog_comment_reports_status_idx").on(table.status, table.createdAt.desc()),
    check(
      "blog_comment_reports_comment_len",
      sql`char_length(btrim(${table.comment})) between 1 and 2000`,
    ),
  ],
);

/** One row is one arrival on a published article. A later open after a quiet half hour is another row. */
export const blogPostViews = pgTable(
  "blog_post_views",
  {
    id: uuid("id").primaryKey(),
    postId: uuid("post_id")
      .notNull()
      .references(() => blogPosts.id, { onDelete: "cascade" }),
    visitorId: varchar("visitor_id", { length: 36 }).notNull(),
    day: date("day").notNull(),
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
    source: varchar("source", { length: 16 }),
  },
  (table) => [
    index("blog_post_views_post_seen_idx").on(table.postId, table.seenAt),
    index("blog_post_views_post_day_idx").on(table.postId, table.day),
    index("blog_post_views_visitor_idx").on(table.postId, table.visitorId, table.seenAt),
  ],
);

/** Post-image of one article. At most 20 rows. The author reads the diff. Install with `npm run blog:install`. */
export const blogPostRevisions = pgTable(
  "blog_post_revisions",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    postId: uuid("post_id")
      .notNull()
      .references(() => blogPosts.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    actorUserId: uuid("actor_user_id"),
    source: varchar("source", { length: 16 }).notNull(),
    kind: varchar("kind", { length: 8 }).notNull(),
    snapshot: jsonb("snapshot").$type<Record<string, string>>().notNull(),
  },
  (table) => [index("blog_post_revisions_post_idx").on(table.postId, table.id.desc())],
);

/** Catalog sections, sports, themes from trainer descriptions, and tags an author typed. */
export const blogTags = pgTable(
  "blog_tags",
  {
    id: uuid("id").primaryKey(),
    slug: varchar("slug", { length: 60 }).notNull(),
    label: varchar("label", { length: 80 }).notNull(),
    kind: varchar("kind", { length: 16 }).notNull(),
    parentSlug: varchar("parent_slug", { length: 40 }).notNull().default(""),
    sort: integer("sort").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("blog_tags_slug_idx").on(table.slug)],
);

export const blogPostTags = pgTable(
  "blog_post_tags",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => blogPosts.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => blogTags.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.postId, table.tagId] })],
);
