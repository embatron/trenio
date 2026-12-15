import { isGodUser } from "@/lib/auth/god";
import type { UserRole } from "@/lib/auth/types";

export const NOTICE_KINDS = [
  "message",
  "blog_mention",
  "comment_mention",
  "blog_comment",
  "blog_decision",
  "review",
  "card",
  "like",
] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

export type NoticeFamily = "message" | "blog" | "other";

/** One page of the bell. The panel asks for the next page as it scrolls. */
export const NOTICE_PAGE_SIZE = 6;

export function noticeFamily(kind: NoticeKind): NoticeFamily {
  if (kind === "message") return "message";
  if (kind === "review" || kind === "card" || kind === "like") return "other";
  return "blog";
}

export function noticeFamilyLabel(family: NoticeFamily) {
  if (family === "message") return "Сообщение";
  if (family === "blog") return "Статьи";
  return "Остальное";
}

/** The short name spoken with the row icon. */
export function noticeKindLabel(kind: NoticeKind) {
  if (kind === "message") return "Сообщение";
  if (kind === "review") return "Отзыв";
  if (kind === "card") return "Карточка";
  if (kind === "like") return "Лайкос";
  if (kind === "blog_comment" || kind === "comment_mention") return "Комментарий";
  return "Статья";
}

/**
 * The project lead already gets the letter for a blog decision, a review, and a card status.
 * The bell does not repeat that letter. Messages, mentions, and comments stay.
 */
export function noticeCoveredByLetter(userId: string, kind: NoticeKind) {
  return isGodUser(userId) && (kind === "blog_decision" || kind === "review" || kind === "card");
}

export function noticeDedupe(kind: NoticeKind, target: string, nick = "") {
  if (!nick) return `${kind}:${target}`;
  return `${kind}:${target}:${nick}`;
}

export function noticeKeyPrefix(kind: Exclude<NoticeKind, "message">, target: string) {
  return `${kind}:${target}:`;
}

/** The other participant opens this conversation from the bell. */
export function messageNoticePath(roles: readonly UserRole[], conversationId: string) {
  if (roles.includes("admin") || roles.includes("superadmin")) {
    return `/admin/messages?conversation=${conversationId}`;
  }
  if (roles.includes("trainer") || roles.includes("club")) {
    return `/me/messages/${conversationId}`;
  }
  return `/account/messages/${conversationId}`;
}

/** Drop the author and a nick that is not a published trainer. One row per account. */
export function mentionRecipients(
  nicks: readonly string[],
  directory: ReadonlyMap<string, { userId: string }>,
  authorUserId: string,
) {
  const seen = new Set<string>();
  const list: Array<{ nick: string; userId: string }> = [];
  for (const nick of nicks) {
    const hit = directory.get(nick);
    if (!hit || hit.userId === authorUserId || seen.has(hit.userId)) continue;
    seen.add(hit.userId);
    list.push({ nick, userId: hit.userId });
  }
  return list;
}

/**
 * A published comment tells the article author, and a reply tells the parent author.
 * The commenter is skipped. One account gets the reply row rather than both.
 */
export function commentNoticeRecipients(input: {
  commenterId: string;
  postAuthorId: string;
  parentAuthorId: string | null;
  parentVisible: boolean;
}) {
  const list: Array<{ userId: string; reply: boolean }> = [];
  const seen = new Set<string>();
  const add = (userId: string | null, reply: boolean) => {
    if (!userId || userId === input.commenterId || seen.has(userId)) return;
    seen.add(userId);
    list.push({ userId, reply });
  };
  if (input.parentVisible) add(input.parentAuthorId, true);
  add(input.postAuthorId, false);
  return list;
}

export function reviewAuthorNotice(
  status: "published" | "rejected",
  slug: string,
  trainerName: string,
) {
  const published = status === "published";
  return {
    title: trainerName,
    detail: published ? "Ваш отзыв опубликован" : "Ваш отзыв отклонён",
    href: published ? `/trainers/${slug}#reviews` : "/account/reviews",
  };
}

export function reviewReceivedNotice(authorName: string) {
  return {
    title: authorName,
    detail: "Новый отзыв",
    href: "/me/reviews",
  };
}

export function reviewReplyNotice(name: string, audience: "author" | "trainer") {
  return {
    title: name,
    detail: "Вам ответили на отзыв",
    href: audience === "author" ? "/account/reviews" : "/me/reviews",
  };
}

export function blogDecisionNotice(input: {
  title: string;
  decision: "published" | "rejected";
  update: boolean;
  path: string | null;
  postId: string;
}) {
  const published = input.decision === "published";
  const detail = input.update
    ? published
      ? "Изменения в статье опубликованы"
      : "Изменения не прошли модерацию"
    : published
      ? "Ваша статья опубликована"
      : "Ваша статья не прошла модерацию";
  return {
    title: input.title,
    detail,
    href: published && input.path ? input.path : `/me/blog/${input.postId}`,
  };
}

export function blogCommentNotice(input: {
  authorName: string;
  path: string;
  commentId: string;
  reply: boolean;
}) {
  return {
    title: input.authorName || "Комментарий",
    detail: input.reply ? "Ответ на ваш комментарий" : "Новый комментарий к статье",
    href: `${input.path}#comment-${input.commentId}`,
  };
}

export function likeNotice(name: string) {
  return {
    title: name.trim() || "Лайкос",
    detail: "Новый лайкос",
    href: "/me/likes",
  };
}

export function cardNotice(title: string, lead: string, slug: string, published: boolean) {
  return {
    title,
    detail: lead,
    href: published ? `/trainers/${slug}` : "/me",
  };
}
