import { and, count, desc, eq, isNull, lt, notInArray, or, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { blogComments, blogPosts } from "@/db/schema/blog";
import { accountNotices } from "@/db/schema/notices";
import { trainerProfiles } from "@/db/schema/trainer-profiles";
import { userRoles, users } from "@/db/schema/users";
import { accountNick } from "@/lib/auth/login-name";
import { accountLikePersonName } from "@/lib/catalog/account-like-rules";
import type { UserRole } from "@/lib/auth/types";
import { documentMentionNicks, trainerMentionToken } from "@/lib/blog/document";
import { blogArticlePath } from "@/lib/blog/preview";
import { joinTrainerName } from "@/lib/catalog/trainer-name";
import { isUnlistedTrainer } from "@/lib/catalog/unlisted-trainer";
import { logCaught, writeLog } from "@/lib/log/logger";
import { profileStatusNotice } from "@/lib/mail/notice-rules";
import {
  blogCommentNotice,
  blogDecisionNotice,
  cardNotice,
  commentNoticeRecipients,
  likeNotice,
  mentionRecipients,
  messageNoticePath,
  noticeCoveredByLetter,
  noticeDedupe,
  noticeFamily,
  noticeKeyPrefix,
  NOTICE_PAGE_SIZE,
  reviewAuthorNotice,
  reviewReceivedNotice,
  reviewReplyNotice,
  type NoticeFamily,
  type NoticeKind,
} from "@/lib/notices/logic";

export type NoticeItem = {
  id: string;
  kind: NoticeKind;
  family: NoticeFamily;
  title: string;
  detail: string;
  href: string;
  unread: boolean;
  at: string;
};

export type NoticeCursor = { at: string; id: string };

export type NoticeList = {
  unread: number;
  items: NoticeItem[];
  next: NoticeCursor | null;
};

function missingTable(error: unknown) {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if ((current as { code?: string }).code === "42P01") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

function clip(value: string, max: number) {
  const text = value.trim();
  return (text || "Оповещение").slice(0, max);
}

async function saveNotice(input: {
  userId: string;
  kind: NoticeKind;
  dedupeKey: string;
  title: string;
  detail: string;
  href: string;
  reopen: boolean;
}) {
  if (noticeCoveredByLetter(input.userId, input.kind)) return;
  const title = clip(input.title, 180);
  const detail = input.detail.trim().slice(0, 240);
  const href = input.href.slice(0, 300);
  const now = new Date();
  await getDb()
    .insert(accountNotices)
    .values({
      userId: input.userId,
      kind: input.kind,
      dedupeKey: input.dedupeKey,
      title,
      detail,
      href,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [accountNotices.userId, accountNotices.dedupeKey],
      set: {
        title,
        detail,
        href,
        updatedAt: now,
        ...(input.reopen ? { readAt: null } : {}),
      },
    });
}

async function dropStale(prefix: string, keep: string[]) {
  const scoped = sql`starts_with(${accountNotices.dedupeKey}, ${prefix})`;
  await getDb()
    .delete(accountNotices)
    .where(keep.length ? and(scoped, notInArray(accountNotices.dedupeKey, keep)) : scoped);
}

async function mentionDirectory() {
  const rows = await getDb()
    .select({
      userId: trainerProfiles.ownerUserId,
      email: users.email,
      handle: trainerProfiles.instagramHandle,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      slug: trainerProfiles.slug,
    })
    .from(trainerProfiles)
    .innerJoin(users, eq(users.id, trainerProfiles.ownerUserId))
    .where(eq(trainerProfiles.status, "published"));
  const directory = new Map<string, { userId: string; name: string }>();
  for (const row of rows) {
    if (!row.userId || isUnlistedTrainer(row.slug)) continue;
    const nick = trainerMentionToken({
      email: row.email,
      handle: row.handle,
      slug: row.slug,
    });
    if (!nick || directory.has(nick)) continue;
    directory.set(nick, {
      userId: row.userId,
      name: joinTrainerName(row.firstName, row.lastName) || nick,
    });
  }
  return directory;
}

async function guarded(action: string, target: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (error) {
    if (missingTable(error)) return;
    logCaught("catalog", action, error, { target });
  }
}

/** One unread row per conversation. A newer message clears the read mark. */
export async function recordMessageNotice(
  conversationId: string,
  senderId: string,
  recipientId: string,
  reopen = true,
  detail = "Новое сообщение",
) {
  if (!recipientId || recipientId === senderId) return;
  await guarded("notice.message", conversationId, async () => {
    const db = getDb();
    const [sender] = await db
      .select({ firstName: users.firstName, lastName: users.lastName, email: users.email })
      .from(users)
      .where(eq(users.id, senderId))
      .limit(1);
    const roles = await db
      .select({ role: userRoles.role })
      .from(userRoles)
      .where(eq(userRoles.userId, recipientId));
    const name = sender
      ? joinTrainerName(sender.firstName, sender.lastName) || accountNick(sender.email)
      : "Сообщение";
    await saveNotice({
      userId: recipientId,
      kind: "message",
      dedupeKey: noticeDedupe("message", conversationId),
      title: name,
      detail,
      href: messageNoticePath(
        roles.map((row) => row.role),
        conversationId,
      ),
      reopen,
    });
  });
}

/** Reading the thread clears that conversation's bell row. */
export async function readMessageNotice(userId: string, conversationId: string) {
  await guarded("notice.message", conversationId, async () => {
    await getDb()
      .update(accountNotices)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(accountNotices.userId, userId),
          eq(accountNotices.dedupeKey, noticeDedupe("message", conversationId)),
          isNull(accountNotices.readAt),
        ),
      );
  });
}

/** The live published text is the only article that can mention someone. */
export async function syncPublishedPostMentions(postId: string) {
  await guarded("notice.mention", postId, async () => {
    const [post] = await getDb()
      .select({
        id: blogPosts.id,
        title: blogPosts.title,
        body: blogPosts.body,
        status: blogPosts.status,
        authorUserId: blogPosts.authorUserId,
        categorySlug: blogPosts.categorySlug,
        slug: blogPosts.slug,
      })
      .from(blogPosts)
      .where(eq(blogPosts.id, postId))
      .limit(1);
    const prefix = noticeKeyPrefix("blog_mention", postId);
    if (!post || post.status !== "published") {
      await dropStale(prefix, []);
      return;
    }
    const path = blogArticlePath(post.categorySlug, post.slug);
    if (!path) {
      await dropStale(prefix, []);
      return;
    }
    const directory = await mentionDirectory();
    const hits = mentionRecipients(documentMentionNicks(post.body), directory, post.authorUserId);
    const keep: string[] = [];
    for (const hit of hits) {
      const key = noticeDedupe("blog_mention", postId, hit.nick);
      keep.push(key);
      await saveNotice({
        userId: hit.userId,
        kind: "blog_mention",
        dedupeKey: key,
        title: post.title || "Статья",
        detail: "Вас упомянули в статье",
        href: path,
        reopen: false,
      });
    }
    await dropStale(prefix, keep);
    if (hits.length) {
      void writeLog({
        level: "info",
        domain: "catalog",
        action: "notice.mention",
        outcome: "success",
        message: "Упоминание в статье.",
        target: postId,
        context: { count: hits.length },
      });
    }
  });
}

/** A published comment. Hiding or removing it drops the mention and the comment row. */
export async function syncCommentNotice(commentId: string) {
  await guarded("notice.mention", commentId, async () => {
    const [comment] = await getDb()
      .select({
        id: blogComments.id,
        body: blogComments.body,
        status: blogComments.status,
        userId: blogComments.userId,
        authorName: blogComments.authorName,
        parentId: blogComments.parentId,
        postId: blogComments.postId,
        postAuthorId: blogPosts.authorUserId,
        categorySlug: blogPosts.categorySlug,
        slug: blogPosts.slug,
        postStatus: blogPosts.status,
      })
      .from(blogComments)
      .innerJoin(blogPosts, eq(blogPosts.id, blogComments.postId))
      .where(eq(blogComments.id, commentId))
      .limit(1);
    const mentionPrefix = noticeKeyPrefix("comment_mention", commentId);
    const commentPrefix = noticeKeyPrefix("blog_comment", commentId);
    const path =
      comment && comment.postStatus === "published"
        ? blogArticlePath(comment.categorySlug, comment.slug)
        : null;
    if (!comment || comment.status !== "published" || !path) {
      await dropStale(mentionPrefix, []);
      await dropStale(commentPrefix, []);
      return;
    }
    const directory = await mentionDirectory();
    const hits = mentionRecipients(
      documentMentionNicks({ version: 1, blocks: [{ type: "paragraph", spans: [{ text: comment.body }] }] }),
      directory,
      comment.userId,
    );
    const mentionKeep: string[] = [];
    for (const hit of hits) {
      const key = noticeDedupe("comment_mention", commentId, hit.nick);
      mentionKeep.push(key);
      await saveNotice({
        userId: hit.userId,
        kind: "comment_mention",
        dedupeKey: key,
        title: comment.authorName || "Комментарий",
        detail: "Вас упомянули в комментарии",
        href: `${path}#comment-${commentId}`,
        reopen: false,
      });
    }
    await dropStale(mentionPrefix, mentionKeep);

    let parentAuthorId: string | null = null;
    let parentVisible = false;
    if (comment.parentId) {
      const [parent] = await getDb()
        .select({ userId: blogComments.userId, status: blogComments.status })
        .from(blogComments)
        .where(eq(blogComments.id, comment.parentId))
        .limit(1);
      parentAuthorId = parent?.userId ?? null;
      parentVisible = parent?.status === "published";
    }
    const recipients = commentNoticeRecipients({
      commenterId: comment.userId,
      postAuthorId: comment.postAuthorId,
      parentAuthorId,
      parentVisible,
    });
    const commentKeep: string[] = [];
    for (const recipient of recipients) {
      const key = noticeDedupe("blog_comment", commentId, recipient.reply ? "reply" : "post");
      const copy = blogCommentNotice({
        authorName: comment.authorName,
        path,
        commentId,
        reply: recipient.reply,
      });
      commentKeep.push(key);
      await saveNotice({
        userId: recipient.userId,
        kind: "blog_comment",
        dedupeKey: key,
        title: copy.title,
        detail: copy.detail,
        href: copy.href,
        reopen: false,
      });
    }
    await dropStale(commentPrefix, commentKeep);
    if (hits.length || recipients.length) {
      void writeLog({
        level: "info",
        domain: "catalog",
        action: "notice.mention",
        outcome: "success",
        message: "Комментарий к статье.",
        target: commentId,
        context: { mentions: hits.length, comments: recipients.length },
      });
    }
  });
}

/** Staff published or rejected a review. The row stores no review text. */
export async function recordReviewNotices(input: {
  reviewId: string;
  status: "published" | "rejected";
  authorUserId: string;
  authorName: string;
  trainerName: string;
  trainerSlug: string;
  ownerUserId: string | null;
}) {
  await guarded("notice.review", input.reviewId, async () => {
    const author = reviewAuthorNotice(input.status, input.trainerSlug, input.trainerName);
    const authorSkipped = noticeCoveredByLetter(input.authorUserId, "review");
    if (!authorSkipped) {
      await saveNotice({
        userId: input.authorUserId,
        kind: "review",
        dedupeKey: noticeDedupe("review", input.reviewId, "author"),
        title: author.title,
        detail: author.detail,
        href: author.href,
        reopen: true,
      });
    }
    const trainerKey = noticeDedupe("review", input.reviewId, "trainer");
    const tellTrainer =
      input.status === "published" &&
      Boolean(input.ownerUserId) &&
      input.ownerUserId !== input.authorUserId &&
      !noticeCoveredByLetter(input.ownerUserId ?? "", "review");
    if (tellTrainer && input.ownerUserId) {
      const received = reviewReceivedNotice(input.authorName);
      await saveNotice({
        userId: input.ownerUserId,
        kind: "review",
        dedupeKey: trainerKey,
        title: received.title,
        detail: received.detail,
        href: received.href,
        reopen: true,
      });
    } else {
      await getDb()
        .delete(accountNotices)
        .where(and(eq(accountNotices.dedupeKey, trainerKey), eq(accountNotices.kind, "review")));
    }
    if (!authorSkipped || tellTrainer) {
      void writeLog({
        level: "info",
        domain: "catalog",
        action: "notice.review",
        outcome: "success",
        message: input.status === "published" ? "Оповещение: отзыв опубликован." : "Оповещение: отзыв отклонён.",
        target: input.trainerSlug,
      });
    }
  });
}

/** The other person in a review thread. The reply text stays out of the row. */
export async function recordReviewReplyNotice(input: {
  reviewId: string;
  role: "trainer" | "author";
  authorUserId: string;
  authorName: string;
  trainerSlug: string;
}) {
  await guarded("notice.review", input.reviewId, async () => {
    const [owner] = await getDb()
      .select({
        ownerUserId: trainerProfiles.ownerUserId,
        firstName: trainerProfiles.firstName,
        lastName: trainerProfiles.lastName,
        fullName: trainerProfiles.fullName,
      })
      .from(trainerProfiles)
      .where(eq(trainerProfiles.slug, input.trainerSlug))
      .limit(1);
    const trainerName = owner
      ? joinTrainerName(owner.firstName, owner.lastName) || owner.fullName || input.trainerSlug
      : input.trainerSlug;
    const toAuthor = input.role === "trainer";
    const userId = toAuthor ? input.authorUserId : owner?.ownerUserId;
    if (!userId || noticeCoveredByLetter(userId, "review")) return;
    if (toAuthor && userId === owner?.ownerUserId) return;
    if (!toAuthor && userId === input.authorUserId) return;
    const copy = reviewReplyNotice(toAuthor ? trainerName : input.authorName, toAuthor ? "author" : "trainer");
    await saveNotice({
      userId,
      kind: "review",
      dedupeKey: noticeDedupe("review", input.reviewId, "reply"),
      title: copy.title,
      detail: copy.detail,
      href: copy.href,
      reopen: true,
    });
  });
}

/** Staff published or rejected an article, including a working copy. */
export async function recordBlogDecisionNotice(input: {
  userId: string;
  postId: string;
  title: string;
  decision: "published" | "rejected";
  update: boolean;
  path: string | null;
}) {
  if (!input.userId || noticeCoveredByLetter(input.userId, "blog_decision")) return;
  await guarded("notice.blog", input.postId, async () => {
    const copy = blogDecisionNotice(input);
    await saveNotice({
      userId: input.userId,
      kind: "blog_decision",
      dedupeKey: noticeDedupe("blog_decision", input.postId),
      title: copy.title,
      detail: copy.detail,
      href: copy.href,
      reopen: true,
    });
    void writeLog({
      level: "info",
      domain: "catalog",
      action: "notice.blog",
      outcome: "success",
      message: "Оповещение о решении по статье.",
      target: input.postId,
      context: { decision: input.decision, update: input.update },
    });
  });
}

/** One row per person who liked this card. Taking the like back removes that row. */
export async function recordLikeNotice(input: {
  ownerUserId: string;
  actorUserId: string;
  profileId: string;
}) {
  if (!input.ownerUserId || input.ownerUserId === input.actorUserId) return;
  await guarded("notice.like", input.profileId, async () => {
    const [actor] = await getDb()
      .select({
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        status: users.status,
      })
      .from(users)
      .where(eq(users.id, input.actorUserId))
      .limit(1);
    const copy = likeNotice(
      actor
        ? accountLikePersonName(actor.firstName, actor.lastName, actor.email, actor.status)
        : "Лайкос",
    );
    await saveNotice({
      userId: input.ownerUserId,
      kind: "like",
      dedupeKey: noticeDedupe("like", input.profileId, input.actorUserId),
      title: copy.title,
      detail: copy.detail,
      href: copy.href,
      reopen: true,
    });
  });
}

export async function clearLikeNotice(ownerUserId: string, profileId: string, actorUserId: string) {
  if (!ownerUserId || !actorUserId) return;
  await guarded("notice.like", profileId, async () => {
    await getDb()
      .delete(accountNotices)
      .where(
        and(
          eq(accountNotices.userId, ownerUserId),
          eq(accountNotices.dedupeKey, noticeDedupe("like", profileId, actorUserId)),
        ),
      );
  });
}

/** The same status letter, as a bell row. Password and sign-in letters stay out. */
export async function recordCardNotice(input: {
  userId: string;
  slug: string;
  previous: string;
  next: string;
}) {
  const note = profileStatusNotice(input.previous, input.next);
  if (!note || !input.userId || noticeCoveredByLetter(input.userId, "card")) return;
  await guarded("notice.card", input.slug, async () => {
    const copy = cardNotice(note.title, note.lead, input.slug, input.next === "published");
    await saveNotice({
      userId: input.userId,
      kind: "card",
      dedupeKey: noticeDedupe("card", input.slug),
      title: copy.title,
      detail: copy.detail,
      href: copy.href,
      reopen: true,
    });
  });
}

export async function listNotices(userId: string, cursor?: NoticeCursor | null): Promise<NoticeList> {
  try {
    const db = getDb();
    const [unreadRow] = await db
      .select({ total: count() })
      .from(accountNotices)
      .where(and(eq(accountNotices.userId, userId), isNull(accountNotices.readAt)));
    const at = cursor?.at ? new Date(cursor.at) : null;
    const older =
      at && !Number.isNaN(at.getTime()) && cursor?.id
        ? or(
            lt(accountNotices.updatedAt, at),
            and(eq(accountNotices.updatedAt, at), lt(accountNotices.id, cursor.id)),
          )
        : undefined;
    const rows = await db
      .select({
        id: accountNotices.id,
        kind: accountNotices.kind,
        title: accountNotices.title,
        detail: accountNotices.detail,
        href: accountNotices.href,
        readAt: accountNotices.readAt,
        updatedAt: accountNotices.updatedAt,
      })
      .from(accountNotices)
      .where(older ? and(eq(accountNotices.userId, userId), older) : eq(accountNotices.userId, userId))
      .orderBy(desc(accountNotices.updatedAt), desc(accountNotices.id))
      .limit(NOTICE_PAGE_SIZE + 1);
    const more = rows.length > NOTICE_PAGE_SIZE;
    const page = more ? rows.slice(0, NOTICE_PAGE_SIZE) : rows;
    const last = page.at(-1);
    return {
      unread: Number(unreadRow?.total) || 0,
      items: page.map((row) => ({
        id: row.id,
        kind: row.kind,
        family: noticeFamily(row.kind),
        title: row.title,
        detail: row.detail,
        href: row.href,
        unread: row.readAt == null,
        at: row.updatedAt.toISOString(),
      })),
      next: more && last ? { at: last.updatedAt.toISOString(), id: last.id } : null,
    };
  } catch (error) {
    if (!missingTable(error)) logCaught("account", "notice.list", error, { actorUserId: userId });
    return { unread: 0, items: [], next: null };
  }
}

export async function markNoticesRead(userId: string, input: { id?: string; all?: boolean }) {
  try {
    const now = new Date();
    if (input.all) {
      await getDb()
        .update(accountNotices)
        .set({ readAt: now })
        .where(and(eq(accountNotices.userId, userId), isNull(accountNotices.readAt)));
    } else if (input.id) {
      await getDb()
        .update(accountNotices)
        .set({ readAt: now })
        .where(
          and(
            eq(accountNotices.id, input.id),
            eq(accountNotices.userId, userId),
            isNull(accountNotices.readAt),
          ),
        );
    }
    void writeLog({
      level: "info",
      domain: "account",
      action: "notice.read",
      outcome: "success",
      message: input.all ? "Оповещения прочитаны." : "Оповещение прочитано.",
      actorUserId: userId,
      target: input.id ?? userId,
      route: "/",
    });
    return { ok: true as const };
  } catch (error) {
    if (missingTable(error)) return { ok: true as const };
    logCaught("account", "notice.read", error, { actorUserId: userId, target: input.id });
    throw error;
  }
}
