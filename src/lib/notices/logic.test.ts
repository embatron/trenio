import assert from "node:assert/strict";
import test from "node:test";

import { blogMentionNicksIn, documentMentionNicks } from "@/lib/blog/document";
import {
  blogCommentNotice,
  blogDecisionNotice,
  cardNotice,
  commentNoticeRecipients,
  mentionRecipients,
  messageNoticePath,
  noticeCoveredByLetter,
  noticeDedupe,
  noticeFamily,
  noticeFamilyLabel,
  noticeKindLabel,
  reviewAuthorNotice,
  reviewReceivedNotice,
  reviewReplyNotice,
  likeNotice,
} from "@/lib/notices/logic";

test("the project lead gets the letter without a second bell row", () => {
  const lead = "00000000-0000-0000-0000-000000000000";
  assert.equal(noticeCoveredByLetter(lead, "blog_decision"), true);
  assert.equal(noticeCoveredByLetter(lead, "review"), true);
  assert.equal(noticeCoveredByLetter(lead, "card"), true);
  assert.equal(noticeCoveredByLetter(lead, "message"), false);
  assert.equal(noticeCoveredByLetter(lead, "blog_comment"), false);
  assert.equal(noticeCoveredByLetter("11111111-1111-4111-8111-111111111111", "blog_decision"), false);
});

test("a mention is an @nick, and a mailbox written in a word is not", () => {
  assert.deepEqual(blogMentionNicksIn("Смотрите @test-trener. и почту anna@mail.ru."), [
    "test-trener",
  ]);
  assert.deepEqual(blogMentionNicksIn("Напишите на anna@mail.ru"), []);
  assert.deepEqual(
    documentMentionNicks({
      version: 1,
      blocks: [
        { type: "paragraph", spans: [{ text: "Тренер @test-trener." }] },
        { type: "image", src: "/media/blog/x/a.jpg", alt: "@test-trener" },
      ],
    }),
    ["test-trener"],
  );
});

test("the author and an unknown nick do not get a mention notice", () => {
  const directory = new Map([
    ["test-trener", { userId: "owner" }],
    ["anna", { userId: "reader" }],
  ]);
  assert.deepEqual(mentionRecipients(["test-trener", "anna", "nobody"], directory, "reader"), [
    { nick: "test-trener", userId: "owner" },
  ]);
  assert.deepEqual(mentionRecipients(["anna"], directory, "reader"), []);
});

test("a notice keeps one row per conversation or per mention", () => {
  assert.equal(noticeDedupe("message", "conv"), "message:conv");
  assert.equal(noticeDedupe("blog_mention", "post", "test-trener"), "blog_mention:post:test-trener");
  assert.equal(noticeDedupe("blog_decision", "post"), "blog_decision:post");
  assert.equal(noticeFamily("message"), "message");
  assert.equal(noticeFamily("blog_comment"), "blog");
  assert.equal(noticeFamily("review"), "other");
  assert.equal(noticeFamilyLabel("blog"), "Статьи");
  assert.equal(noticeKindLabel("review"), "Отзыв");
  assert.equal(noticeKindLabel("blog_comment"), "Комментарий");
  assert.equal(noticeKindLabel("blog_decision"), "Статья");
  assert.equal(noticeKindLabel("card"), "Карточка");
  assert.equal(noticeKindLabel("like"), "Лайкос");
  assert.equal(noticeFamily("like"), "other");
  assert.deepEqual(likeNotice("Анна"), {
    title: "Анна",
    detail: "Новый лайкос",
    href: "/me/likes",
  });
  assert.equal(messageNoticePath(["trainer"], "conv"), "/me/messages/conv");
  assert.equal(messageNoticePath(["user"], "conv"), "/account/messages/conv");
  assert.equal(
    messageNoticePath(["trainer", "admin"], "conv"),
    "/admin/messages?conversation=conv",
  );
});

test("a comment tells the article author, and a reply tells the parent first", () => {
  assert.deepEqual(
    commentNoticeRecipients({
      commenterId: "reader",
      postAuthorId: "author",
      parentAuthorId: null,
      parentVisible: false,
    }),
    [{ userId: "author", reply: false }],
  );
  assert.deepEqual(
    commentNoticeRecipients({
      commenterId: "reader",
      postAuthorId: "author",
      parentAuthorId: "author",
      parentVisible: true,
    }),
    [{ userId: "author", reply: true }],
  );
  assert.deepEqual(
    commentNoticeRecipients({
      commenterId: "author",
      postAuthorId: "author",
      parentAuthorId: null,
      parentVisible: false,
    }),
    [],
  );
  assert.equal(
    blogCommentNotice({
      authorName: "Анна",
      path: "/blog/fitnes/beg",
      commentId: "c1",
      reply: false,
    }).detail,
    "Новый комментарий к статье",
  );
});

test("a review, an article, and a card each have a short row and no body", () => {
  assert.deepEqual(reviewAuthorNotice("published", "anna", "Анна"), {
    title: "Анна",
    detail: "Ваш отзыв опубликован",
    href: "/trainers/anna#reviews",
  });
  assert.equal(reviewAuthorNotice("rejected", "anna", "Анна").href, "/account/reviews");
  assert.equal(reviewReceivedNotice("Клиент").detail, "Новый отзыв");
  assert.equal(reviewReplyNotice("Анна", "trainer").href, "/me/reviews");
  assert.equal(
    blogDecisionNotice({
      title: "Бег",
      decision: "rejected",
      update: true,
      path: "/blog/fitnes/beg",
      postId: "post",
    }).detail,
    "Изменения не прошли модерацию",
  );
  assert.equal(
    blogDecisionNotice({
      title: "Бег",
      decision: "published",
      update: false,
      path: "/blog/fitnes/beg",
      postId: "post",
    }).href,
    "/blog/fitnes/beg",
  );
  assert.equal(cardNotice("Карточка опубликована", "Она уже в каталоге.", "anna", true).href, "/trainers/anna");
  assert.equal(cardNotice("Карточка скрыта", "В каталоге её сейчас нет.", "anna", false).href, "/me");
});
