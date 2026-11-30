/**
 * Local notice samples for `test-trener`.
 *
 * Adds one sentence with @nick to another trainer's published article,
 * one comment that names the same nick, and one message notice when a
 * thread already exists. Refuses any database that is not loopback.
 *
 *   npx tsx --env-file=.env scripts/seed-test-trener-notices.ts
 */
import { eq, and, asc, desc, isNull, ne, or, sql } from "drizzle-orm";

import { hashPassword, normalizeEmail } from "@/auth/password";
import { closeDb, getDb } from "@/db";
import { blogComments, blogPosts } from "@/db/schema/blog";
import { conversations, messages } from "@/db/schema/messages";
import { trainerProfiles } from "@/db/schema/trainer-profiles";
import { userRoles, users } from "@/db/schema/users";
import { accountNick } from "@/lib/auth/login-name";
import { isPendingSignupEmail } from "@/lib/auth/pending-email";
import { blogMentionNick, type BlogDocument } from "@/lib/blog/document";
import { blogArticlePath } from "@/lib/blog/preview";
import { joinTrainerName } from "@/lib/catalog/trainer-name";
import { sendMessage } from "@/lib/messages/service";
import {
  listNotices,
  recordBlogDecisionNotice,
  recordCardNotice,
  recordMessageNotice,
  recordReviewNotices,
  recordReviewReplyNotice,
  syncCommentNotice,
  syncPublishedPostMentions,
} from "@/lib/notices/service";
import type { NoticeCursor } from "@/lib/notices/service";
import type { UserRole } from "@/lib/auth/types";
import { installNoticeTables } from "./apply-notices.ts";

const EMAIL = normalizeEmail("test-trener@trenio.local");
const READER_EMAIL = normalizeEmail("notice-reader@trenio.local");
const COMMENT_ID = "11111111-1111-4111-8111-111111111101";
const MESSAGE_CLIENT_ID = "11111111-1111-4111-8111-111111111102";
const PUBLISHED_REVIEW = "11111111-1111-4111-8111-111111111103";
const OWN_COMMENT_ID = "11111111-1111-4111-8111-111111111104";
const REJECTED_REVIEW = "11111111-1111-4111-8111-111111111105";
const RECEIVED_REVIEW = "11111111-1111-4111-8111-111111111106";
const MARKER = "Локальная проверка упоминания";

function assertLocalFixture() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("test-trener notices stay off production.");
  }
  const origin = (process.env.APP_URL ?? "").replace(/\/$/, "");
  if (origin !== "http://trenio.local") {
    throw new Error("Notices for test-trener are created only when APP_URL is http://trenio.local.");
  }
  let host = "";
  try {
    host = new URL(process.env.DATABASE_URL ?? "").hostname;
  } catch {
    throw new Error("DATABASE_URL is not a local database URL.");
  }
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
    throw new Error("Notices for test-trener are created only on a loopback database.");
  }
}

function mentionNick(handle: string | null, email: string) {
  const mailbox = isPendingSignupEmail(email) ? "" : blogMentionNick(accountNick(email));
  return blogMentionNick(handle) || mailbox;
}

function withMarker(body: BlogDocument, nick: string): BlogDocument {
  const line = `${MARKER} @${nick}.`;
  if (JSON.stringify(body).includes(MARKER)) return body;
  return {
    version: 1,
    blocks: [...body.blocks, { type: "paragraph", spans: [{ text: line }] }],
  };
}

async function readerId() {
  const db = getDb();
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, READER_EMAIL))
    .limit(1);
  if (existing) return existing.id;
  const now = new Date();
  const [created] = await db
    .insert(users)
    .values({
      email: READER_EMAIL,
      passwordHash: await hashPassword(`local-${now.getTime()}`),
      passwordSetAt: now,
      firstName: "Анна",
      lastName: "Читатель",
      status: "active",
      emailVerifiedAt: now,
      lastSignupIntent: "client_signup",
    })
    .returning({ id: users.id });
  await db.insert(userRoles).values({ userId: created.id, role: "user" }).onConflictDoNothing();
  return created.id;
}

async function main() {
  assertLocalFixture();
  await installNoticeTables();
  const db = getDb();
  const [trainer] = await db
    .select({
      userId: users.id,
      handle: trainerProfiles.instagramHandle,
      email: users.email,
    })
    .from(trainerProfiles)
    .innerJoin(users, eq(users.id, trainerProfiles.ownerUserId))
    .where(eq(trainerProfiles.slug, "test-trener"))
    .limit(1);
  if (!trainer) throw new Error("test-trener is missing. Run npm run test-trener:seed first.");
  const nick = mentionNick(trainer.handle, trainer.email);
  if (!nick) throw new Error("test-trener has no @nick, so a mention cannot be addressed.");

  const [post] = await db
    .select({
      id: blogPosts.id,
      title: blogPosts.title,
      body: blogPosts.body,
      categorySlug: blogPosts.categorySlug,
      slug: blogPosts.slug,
    })
    .from(blogPosts)
    .where(and(eq(blogPosts.status, "published"), ne(blogPosts.authorUserId, trainer.userId)))
    .orderBy(asc(blogPosts.slug))
    .limit(1);
  if (!post) throw new Error("No published article by another trainer. Run npm run blog:mock first.");
  const next = withMarker(post.body, nick);
  const marked = await db
    .select({ id: blogPosts.id, body: blogPosts.body })
    .from(blogPosts)
    .where(sql`${blogPosts.body}::text like ${"%" + MARKER + "%"}`);
  for (const row of marked) {
    if (row.id === post.id) continue;
    const blocks = row.body.blocks.filter(
      (block) =>
        block.type !== "paragraph" || !block.spans.some((span) => span.text.includes(MARKER)),
    );
    await db
      .update(blogPosts)
      .set({ body: { version: 1, blocks }, updatedAt: new Date() })
      .where(eq(blogPosts.id, row.id));
    await syncPublishedPostMentions(row.id);
  }
  if (next !== post.body) {
    await db
      .update(blogPosts)
      .set({ body: next, updatedAt: new Date() })
      .where(eq(blogPosts.id, post.id));
  }
  await syncPublishedPostMentions(post.id);

  const authorId = await readerId();
  const [reader] = await db
    .select({ firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(users)
    .where(eq(users.id, authorId))
    .limit(1);
  const authorName = reader
    ? joinTrainerName(reader.firstName, reader.lastName) || accountNick(reader.email)
    : "Читатель";
  const commentBody = `Полезный разбор, @${nick}.`;
  await db
    .insert(blogComments)
    .values({
      id: COMMENT_ID,
      postId: post.id,
      userId: authorId,
      authorName,
      body: commentBody,
    })
    .onConflictDoUpdate({
      target: blogComments.id,
      set: { postId: post.id, userId: authorId, authorName, body: commentBody, status: "published" },
    });
  await syncCommentNotice(COMMENT_ID);

  const roles = await db
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.userId, authorId));
  try {
    await sendMessage(
      { id: authorId, roles: roles.map((row) => row.role as UserRole) },
      {
        trainerProfileSlug: "test-trener",
        body: "Это локальная проверка колокольчика.",
        clientId: MESSAGE_CLIENT_ID,
      },
    );
  } catch (error) {
    console.info(error instanceof Error ? error.message : "The sample message was not sent.");
  }

  const [incoming] = await db
    .select({ conversationId: messages.conversationId, senderId: messages.senderId })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, conversations.trainerProfileId))
    .where(
      and(
        ne(messages.senderId, trainer.userId),
        isNull(messages.deletedAt),
        or(
          eq(conversations.userId, trainer.userId),
          eq(trainerProfiles.ownerUserId, trainer.userId),
          eq(conversations.hostUserId, trainer.userId),
        ),
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(1);
  if (incoming) {
    await recordMessageNotice(incoming.conversationId, incoming.senderId, trainer.userId);
  }

  const [other] = await db
    .select({
      slug: trainerProfiles.slug,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
    })
    .from(trainerProfiles)
    .where(and(eq(trainerProfiles.status, "published"), ne(trainerProfiles.slug, "test-trener")))
    .orderBy(asc(trainerProfiles.slug))
    .limit(1);
  const otherName = other ? joinTrainerName(other.firstName, other.lastName) || other.slug : "Тренер";
  const otherSlug = other?.slug ?? "test-trener";
  await recordReviewNotices({
    reviewId: PUBLISHED_REVIEW,
    status: "published",
    authorUserId: trainer.userId,
    authorName: authorName,
    trainerName: otherName,
    trainerSlug: otherSlug,
    ownerUserId: null,
  });
  await recordReviewNotices({
    reviewId: REJECTED_REVIEW,
    status: "rejected",
    authorUserId: trainer.userId,
    authorName: authorName,
    trainerName: otherName,
    trainerSlug: otherSlug,
    ownerUserId: null,
  });
  await recordReviewNotices({
    reviewId: RECEIVED_REVIEW,
    status: "published",
    authorUserId: authorId,
    authorName,
    trainerName: "test-trener",
    trainerSlug: "test-trener",
    ownerUserId: trainer.userId,
  });
  await recordReviewReplyNotice({
    reviewId: PUBLISHED_REVIEW,
    role: "trainer",
    authorUserId: trainer.userId,
    authorName,
    trainerSlug: otherSlug,
  });
  await recordBlogDecisionNotice({
    userId: trainer.userId,
    postId: post.id,
    title: post.title,
    decision: "published",
    update: false,
    path: blogArticlePath(post.categorySlug, post.slug),
  });
  await recordCardNotice({
    userId: trainer.userId,
    slug: "test-trener",
    previous: "draft",
    next: "published",
  });

  const [ownPost] = await db
    .select({ id: blogPosts.id })
    .from(blogPosts)
    .where(and(eq(blogPosts.status, "published"), eq(blogPosts.authorUserId, trainer.userId)))
    .limit(1);
  if (ownPost) {
    await db
      .insert(blogComments)
      .values({
        id: OWN_COMMENT_ID,
        postId: ownPost.id,
        userId: authorId,
        authorName,
        body: "Спасибо, полезный разбор.",
      })
      .onConflictDoUpdate({
        target: blogComments.id,
        set: { postId: ownPost.id, userId: authorId, authorName, body: "Спасибо, полезный разбор.", status: "published" },
      });
    await syncCommentNotice(OWN_COMMENT_ID);
  }

  const path = blogArticlePath(post.categorySlug, post.slug);
  const required = [
    "Новое сообщение",
    "Вас упомянули в статье",
    "Вас упомянули в комментарии",
    "Ваша статья опубликована",
    "Ваш отзыв опубликован",
    "Ваш отзыв отклонён",
    "Новый отзыв",
    "Вам ответили на отзыв",
    "Теперь её видно в каталоге.",
  ];
  const seen = new Set<string>();
  const families = new Set<string>();
  let cursor: NoticeCursor | null = null;
  let pages = 0;
  do {
    const page = await listNotices(trainer.userId, cursor);
    pages += 1;
    for (const item of page.items) {
      seen.add(item.detail);
      families.add(item.family);
      if (item.detail.includes("локальная проверка колокольчика") || item.title.includes("локальная проверка колокольчика")) {
        throw new Error("A notice stored the message text.");
      }
    }
    cursor = page.next;
  } while (cursor && pages < 6);
  const missing = required.filter((detail) => !seen.has(detail));
  if (missing.length) throw new Error(`Missing notices: ${missing.join(", ")}`);
  if (pages < 2) throw new Error("The bell did not load a second page.");
  if (!families.has("message") || !families.has("blog") || !families.has("other")) {
    throw new Error("A notice family is missing.");
  }
  console.info(`Notices for @${nick} are ready. ${pages} pages, families ${[...families].join(", ")}.`);
  console.info(`Article and comment: ${path ?? post.title}`);
  console.info(incoming ? "Message notice: one existing thread." : "Message notice: no incoming thread yet.");
  console.info(ownPost ? "Comment on the trainer's article: one row." : "Comment on the trainer's article: no published article yet.");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDb);
