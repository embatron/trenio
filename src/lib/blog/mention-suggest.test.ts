import assert from "node:assert/strict";
import test from "node:test";

import { mentionQuery } from "@/components/blog/blog-mentions";
import { suggestBlogMentions, type BlogMention } from "@/lib/blog/mention-suggest";

const people: BlogMention[] = [
  {
    nick: "potapooff20",
    firstName: "Анна",
    lastName: "Иванова",
    avatar: "",
    slug: "anna",
  },
  {
    nick: "test-trener",
    firstName: "Тест",
    lastName: "Тренер",
    avatar: "",
    slug: "test-trener",
  },
];

test("a mention query is the name after @, and a mailbox is not one", () => {
  assert.equal(mentionQuery("Смотрите @Ан"), "ан");
  assert.equal(mentionQuery("anna@mail.ru"), null);
  assert.equal(mentionQuery("Напишите @"), "");
});

test("suggestions match a name and a nick", () => {
  assert.equal(suggestBlogMentions("ан", people)[0]?.nick, "potapooff20");
  assert.equal(suggestBlogMentions("ivan", people)[0]?.nick, "potapooff20");
  assert.equal(suggestBlogMentions("test", people)[0]?.nick, "test-trener");
  assert.equal(suggestBlogMentions("", people).length, 2);
});
