import assert from "node:assert/strict";
import test from "node:test";

import {
  applyBlogMentions,
  blogAuthorKey,
  blogAuthorLabel,
  blogDekFromDocument,
  blogDocumentToTiptap,
  blogHasBody,
  blogPlainText,
  blogTextLength,
  publicBlogDocument,
  blogSlugFromTitle,
  BLOG_BODY_MAX,
  BLOG_DEK_MAX,
  BLOG_IMAGE_BYTES,
  BLOG_TITLE_MAX,
  isOwnBlogImage,
  readBlogImage,
  parseBlogEmbed,
  readBlogEmbed,
  blogRootReserved,
  blogSectionSlug,
  publishBlockReason,
  sanitizeBlogComment,
  sanitizeBlogDek,
  sanitizeBlogDocument,
  sanitizeBlogTitle,
  tiptapToBlogDocument,
  trainerMentionToken,
} from "@/lib/blog/document";

const POST = "11111111-1111-4111-8111-111111111111";
const PHOTO = `/media/blog/${POST}/abcdef012345.jpg`;

test("an article slug is latin, skips catalog stop-words, and stays within 60 characters", () => {
  assert.equal(blogSlugFromTitle("Как начать бегать по утрам"), "kak-nachat-begat-utram");
  assert.equal(blogSlugFromTitle("  "), "");
  const long = blogSlugFromTitle(
    "Очень длинный заголовок статьи про подготовку к старту сезона и восстановление после нагрузки",
  );
  assert.ok(long.length <= 60);
  assert.equal(long.includes("--"), false);
});

test("instagram and threads embeds keep the permalink and drop the script", () => {
  const instagram = parseBlogEmbed(
    '<blockquote class="instagram-media" data-instgrm-permalink="https://www.instagram.com/p/AbC12/?img_index=1"></blockquote><script src="https://www.instagram.com/embed.js"></script>',
  );
  assert.deepEqual(instagram, { type: "instagram", url: "https://www.instagram.com/p/AbC12" });
  const threads = parseBlogEmbed("https://www.threads.net/@coach.name/post/XYZ_1");
  assert.equal(threads?.type, "threads");
  assert.equal(parseBlogEmbed("<script>alert(1)</script>"), null);
  assert.equal(parseBlogEmbed("https://example.com/p/AbC12"), null);
  assert.deepEqual(parseBlogEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=abc"), {
    type: "youtube",
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  });
  assert.deepEqual(parseBlogEmbed("https://youtu.be/dQw4w9WgXcQ"), {
    type: "youtube",
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  });
  assert.equal(parseBlogEmbed("https://www.youtube.com/watch?v=short"), null);
  assert.deepEqual(parseBlogEmbed("https://www.youtube.com/shorts/dQw4w9WgXcQ"), {
    type: "youtube",
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  });
  assert.deepEqual(parseBlogEmbed("https://m.youtube.com/watch?v=dQw4w9WgXcQ"), {
    type: "youtube",
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  });
  assert.deepEqual(parseBlogEmbed("https://www.threads.com/@coach.name/post/XYZ_1?s=1"), {
    type: "threads",
    url: "https://www.threads.net/@coach.name/post/XYZ_1",
  });
  assert.deepEqual(
    parseBlogEmbed(
      '<blockquote class="instagram-media" data-instgrm-permalink="https://www.instagram.com/reel/AbC12/?utm_source=ig_embed"></blockquote>',
    ),
    { type: "instagram", url: "https://www.instagram.com/reel/AbC12" },
  );
});

test("a pasted embed is read from a messy address and refused when it is not a post", () => {
  const note = "Адрес приведён к ссылке на публикацию. Проверьте, что открывается нужный пост.";
  assert.deepEqual(readBlogEmbed("вот ролик youtu.be/dQw4w9WgXcQ и всё"), {
    ok: true,
    type: "youtube",
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    note,
  });
  assert.deepEqual(readBlogEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), {
    ok: true,
    type: "youtube",
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    note: "",
  });
  assert.equal(readBlogEmbed("https://www.instagram.com/coach.name/").ok, false);
  const short = readBlogEmbed("https://vm.tiktok.com/ZMabc/");
  assert.equal(short.ok, false);
  if (!short.ok) assert.match(short.message, /TikTok/);
  assert.deepEqual(
    readBlogEmbed("https://www.tiktok.com/@coach.name/video/1234567890123456789?is_from_webapp=1"),
    {
      ok: true,
      type: "tiktok",
      url: "https://www.tiktok.com/@coach.name/video/1234567890123456789",
      note,
    },
  );
  assert.deepEqual(
    readBlogEmbed(
      "профиль https://instagram.com/coach и пост https://www.instagram.com/reel/AbC12/",
    ),
    { ok: true, type: "instagram", url: "https://www.instagram.com/reel/AbC12", note },
  );
  assert.equal(readBlogEmbed("https://example.com/watch?v=dQw4w9WgXcQ").ok, false);
  assert.equal(readBlogEmbed("").ok, false);
  const canonical = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  for (const raw of [
    "https://m.youtube.com/shorts/dQw4w9WgXcQ?si=abc",
    "https://music.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/live/dQw4w9WgXcQ",
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
    "https://www.youtube.com/e/dQw4w9WgXcQ",
    "https://www.youtube.com/watch/dQw4w9WgXcQ",
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    "https://www.youtube.com/attribution_link?a=x&u=%2Fwatch%3Fv%3DdQw4w9WgXcQ%26feature%3Dshare",
    '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>',
  ]) {
    assert.deepEqual(parseBlogEmbed(raw), { type: "youtube", url: canonical });
  }
  assert.deepEqual(parseBlogEmbed("https://m.instagram.com/reels/AbC12/?igsh=share"), {
    type: "instagram",
    url: "https://www.instagram.com/reel/AbC12",
  });
  assert.deepEqual(parseBlogEmbed("https://www.instagram.com/coach.name/reel/AbC12/"), {
    type: "instagram",
    url: "https://www.instagram.com/reel/AbC12",
  });
  assert.deepEqual(parseBlogEmbed("https://www.instagram.com/share/reels/AbC12"), {
    type: "instagram",
    url: "https://www.instagram.com/reel/AbC12",
  });
  assert.deepEqual(
    parseBlogEmbed("https://l.instagram.com/?u=https%3A%2F%2Fwww.instagram.com%2Fp%2FAbC12%2F"),
    { type: "instagram", url: "https://www.instagram.com/p/AbC12" },
  );
  assert.equal(readBlogEmbed("https://www.instagram.com/stories/coach/123").ok, false);
  assert.deepEqual(parseBlogEmbed("https://m.threads.net/@coach.name/post/XYZ_1?xmt=1"), {
    type: "threads",
    url: "https://www.threads.net/@coach.name/post/XYZ_1",
  });
  assert.equal(readBlogEmbed("https://www.threads.net/t/XYZ_1").ok, false);
  assert.deepEqual(parseBlogEmbed("https://m.tiktok.com/@coach.name/video/1234567890123456789"), {
    type: "tiktok",
    url: "https://www.tiktok.com/@coach.name/video/1234567890123456789",
  });
  assert.deepEqual(parseBlogEmbed("https://www.tiktok.com/@coach.name/photo/1234567890123456789"), {
    type: "tiktok",
    url: "https://www.tiktok.com/@coach.name/photo/1234567890123456789",
  });
  assert.deepEqual(parseBlogEmbed("https://www.tiktok.com/player/v1/1234567890123456789"), {
    type: "tiktok",
    url: "https://www.tiktok.com/embed/v2/1234567890123456789",
  });
  assert.equal(readBlogEmbed("https://www.tiktok.com/t/ZMabc/").ok, false);
  assert.equal(parseBlogEmbed("https://www.youtube.com/@coach"), null);
});

test("the short text is the first two sentences", () => {
  const document = sanitizeBlogDocument(
    {
      version: 1,
      blocks: [
        {
          type: "paragraph",
          spans: [{ text: "Первая фраза. Вторая фраза! Третья остаётся в статье." }],
        },
      ],
    },
    POST,
  );
  assert.equal(blogDekFromDocument(document), "Первая фраза. Вторая фраза!");
  assert.equal(blogDekFromDocument({ version: 1, blocks: [] }), "");
  const slider = sanitizeBlogDocument(
    {
      version: 1,
      blocks: [
        {
          type: "gallery",
          layout: "slider",
          images: [
            { src: PHOTO, alt: "" },
            { src: PHOTO, alt: "два" },
          ],
        },
      ],
    },
    POST,
  );
  assert.equal(slider.blocks[0]?.type, "gallery");
  if (slider.blocks[0]?.type === "gallery") assert.equal(slider.blocks[0].layout, "slider");
  const tile = sanitizeBlogDocument(
    {
      version: 1,
      blocks: [
        {
          type: "gallery",
          images: [
            { src: PHOTO, alt: "а" },
            { src: PHOTO, alt: "б" },
          ],
        },
      ],
    },
    POST,
  );
  if (tile.blocks[0]?.type === "gallery") assert.equal(tile.blocks[0].layout, "tile");
  const png = Buffer.from([1, 2, 3]).toString("base64");
  const heic = readBlogImage(`data:image/heic;base64,${png}`);
  assert.equal(heic.ok && heic.bytes.length, 3);
  assert.equal(readBlogImage("data:image/svg+xml;base64,PHN2Zy8+").ok, false);
  const big = Buffer.alloc(BLOG_IMAGE_BYTES + 1, 1).toString("base64");
  const oversized = readBlogImage(`data:image/png;base64,${big}`);
  assert.equal(oversized.ok, false);
  if (!oversized.ok) assert.equal(oversized.reason, "size");
  const opened = publicBlogDocument(
    document,
    "Первая фраза. Вторая фраза! Третья остаётся в статье.",
  );
  assert.equal(opened.blocks.length, 0);
  const kept = publicBlogDocument(document, "Другой короткий текст.");
  assert.equal(kept.blocks.length, 1);
  const mentionLead = publicBlogDocument(
    {
      version: 1,
      blocks: [
        { type: "paragraph", spans: [{ text: "@test-trener", mention: "test-trener" }] },
      ],
    },
    "@test-trener",
  );
  assert.equal(mentionLead.blocks.length, 1);
  assert.equal(mentionLead.blocks[0]?.type === "paragraph" && mentionLead.blocks[0].spans[0]?.mention, "test-trener");
});

test("the stored document keeps our photos and drops foreign html", () => {
  const saved = sanitizeBlogDocument(
    {
      version: 1,
      blocks: [
        { type: "paragraph", spans: [{ text: "Привет", bold: true, href: "javascript:alert(1)" }] },
        { type: "image", src: "https://evil.example/a.jpg", alt: "чужое" },
        { type: "image", src: PHOTO, alt: "зал" },
        { type: "gallery", images: [{ src: PHOTO, alt: "" }] },
        { type: "instagram", url: "https://www.instagram.com/reel/Qq1/?hl=ru" },
        { type: "threads", url: "https://www.instagram.com/p/AbC12" },
      ],
    },
    POST,
  );
  assert.equal(saved.blocks[0]?.type, "paragraph");
  assert.equal(
    saved.blocks[0] && "spans" in saved.blocks[0] ? saved.blocks[0].spans[0]?.href : "",
    undefined,
  );
  assert.equal(saved.blocks.filter((block) => block.type === "image").length, 2);
  assert.equal(
    saved.blocks.some((block) => block.type === "instagram"),
    true,
  );
  assert.equal(
    saved.blocks.some((block) => block.type === "threads"),
    false,
  );
  assert.equal(isOwnBlogImage(PHOTO, POST), true);
  assert.equal(isOwnBlogImage(`/blog/${POST}/abcdef012345.jpg`, POST), false);
});

test("a table stays rectangular and the first row is the header", () => {
  const saved = sanitizeBlogDocument(
    {
      version: 1,
      blocks: [
        {
          type: "table",
          rows: [
            [[{ text: "Модель" }], [{ text: "Доход" }], [{ text: "Неявка" }]],
            [[{ text: "Сеть", href: "javascript:alert(1)" }], [{ text: "Платежи" }]],
            [[{ text: "" }], [{ text: " " }]],
          ],
        },
      ],
    },
    POST,
  );
  assert.equal(saved.blocks[0]?.type, "table");
  const rows = saved.blocks[0] && saved.blocks[0].type === "table" ? saved.blocks[0].rows : [];
  assert.equal(rows.length, 2);
  assert.equal(rows[1]?.length, 3);
  assert.equal(rows[1]?.[0]?.[0]?.href, undefined);
  assert.equal(rows[1]?.[2]?.length, 0);
  const again = tiptapToBlogDocument(blogDocumentToTiptap(saved), POST);
  assert.deepEqual(again, saved);
});

test("the editor json round-trips and a picture counts as a body", () => {
  const source = sanitizeBlogDocument(
    {
      version: 1,
      blocks: [
        { type: "heading", level: 2, spans: [{ text: "Старт", italic: true }] },
        { type: "list", ordered: false, items: [[{ text: "разминка" }]] },
        { type: "image", src: PHOTO, alt: "" },
      ],
    },
    POST,
  );
  const again = tiptapToBlogDocument(blogDocumentToTiptap(source), POST);
  assert.deepEqual(again, source);
  assert.equal(
    blogHasBody(
      sanitizeBlogDocument({ version: 1, blocks: [{ type: "image", src: PHOTO, alt: "" }] }, POST),
    ),
    true,
  );
});

test("publish waits for a confirmed published trainer, a title, and a body", () => {
  const empty = sanitizeBlogDocument({ version: 1, blocks: [] }, POST);
  const ready = sanitizeBlogDocument(
    { version: 1, blocks: [{ type: "paragraph", spans: [{ text: "Текст" }] }] },
    POST,
  );
  assert.equal(
    publishBlockReason({
      isTrainer: true,
      confirmed: false,
      pagePublished: true,
      title: "Заголовок",
      document: ready,
    }),
    "Сначала подтвердите почту или телефон.",
  );
  assert.equal(
    publishBlockReason({
      isTrainer: true,
      confirmed: true,
      pagePublished: true,
      title: "Заголовок",
      document: ready,
    }),
    null,
  );
  assert.ok(
    publishBlockReason({
      isTrainer: true,
      confirmed: true,
      pagePublished: true,
      title: "",
      document: empty,
    }),
  );
});

test("absurd input stays text: scripts, foreign files, and format characters do not become content", () => {
  assert.equal(
    sanitizeBlogTitle("Зал\u202e<script>alert(1)</script>"),
    "Зал<script>alert(1)</script>",
  );
  assert.equal(sanitizeBlogComment("<img src=x onerror=alert(1)>"), "<img src=x onerror=alert(1)>");
  const saved = sanitizeBlogDocument(
    {
      version: 1,
      blocks: [
        { type: "paragraph", spans: [{ text: "\u200b\u200b" }] },
        { type: "paragraph", spans: [{ text: "текст", href: "javascript:alert(1)" }] },
        { type: "paragraph", spans: [{ text: "ещё", href: "https://user:pass@evil.example/a" }] },
        { type: "paragraph", spans: [{ text: "данные", href: "data:text/html,hi" }] },
        { type: "youtube", url: "https://evil.example/watch?v=dQw4w9WgXcQ" },
        { type: "image", src: `/media/blog/${POST}/../../etc/passwd`, alt: "<script>" },
        { type: "instagram", url: "<script>alert(1)</script>" },
      ],
    },
    POST,
  );
  assert.equal(saved.blocks.length, 3);
  for (const block of saved.blocks) {
    if (block.type !== "paragraph") assert.fail(block.type);
    assert.equal(block.spans[0]?.href, undefined);
  }
  assert.equal(isOwnBlogImage(`/media/blog/.*/abcdef012345.jpg`, ".*"), false);
  assert.equal(blogHasBody(saved), true);
  const flood = tiptapToBlogDocument(
    {
      type: "doc",
      content: Array.from({ length: 400 }, () => ({
        type: "paragraph",
        content: [{ type: "text", text: "x" }],
      })),
    },
    POST,
  );
  assert.ok(flood.blocks.length <= 200);
});

test("a comment of only format characters is empty, and a phone account is signed with the name", () => {
  assert.equal(sanitizeBlogComment(" \u200b "), "");
  assert.equal(sanitizeBlogComment("Полезно, спасибо"), "Полезно, спасибо");
  assert.equal(blogAuthorLabel("dasafilon@mail.ru", "Анна"), "dasafilon");
  assert.equal(
    blogAuthorLabel(
      "pending.11111111-1111-4111-8111-111111111111@users.trenio.invalid",
      "Анна Иванова",
    ),
    "Анна Иванова",
  );
});

test("the author path is the name, and @handle still names that trainer", () => {
  const author = blogAuthorKey({
    email: "dasafilon@mail.ru",
    handle: "Potapooff20",
    personName: "Анна",
    trainerSlug: "potapooff20",
  });
  assert.equal(author.nick, "anna");
  assert.equal(author.label, "Анна");
  assert.equal(author.mentionNick, "potapooff20");
  assert.ok(author.aliases.includes("potapooff20"));
  assert.equal(author.mention, true);
  const phone = blogAuthorKey({
    email: "pending.11111111-1111-4111-8111-111111111111@users.trenio.invalid",
    handle: "",
    personName: "Анна Иванова",
    trainerSlug: "anna-ivanova",
  });
  assert.equal(phone.mention, false);
  assert.equal(phone.nick, "anna-ivanova");
  const document = applyBlogMentions(
    {
      version: 1,
      blocks: [
        {
          type: "paragraph",
          spans: [{ text: "Смотрите @Potapooff20 и почту anna@mail.ru, не @чужой." }],
        },
      ],
    },
    new Set(["potapooff20"]),
  );
  const spans = document.blocks[0].type === "paragraph" ? document.blocks[0].spans : [];
  assert.equal(
    spans.some((span) => span.mention === "potapooff20"),
    true,
  );
  assert.equal(
    spans.some((span) => span.text.includes("@чужой")),
    true,
  );
  assert.equal(
    spans.some((span) => span.text.includes("anna@mail.ru")),
    true,
  );
});

test("a section is optional, and a child sport maps to its general section", () => {
  const ready = sanitizeBlogDocument(
    { version: 1, blocks: [{ type: "paragraph", spans: [{ text: "Текст" }] }] },
    POST,
  );
  assert.equal(
    publishBlockReason({
      isTrainer: true,
      confirmed: true,
      pagePublished: true,
      title: "Заголовок",
      document: ready,
    }),
    null,
  );
  assert.equal(blogSectionSlug("boks"), "edinoborstva");
  assert.equal(blogSectionSlug("fitnes"), "fitnes");
  assert.equal(blogSectionSlug(""), "");
  assert.equal(blogRootReserved("fitnes"), true);
  assert.equal(blogRootReserved("author"), true);
  assert.equal(blogRootReserved("pervyj-mesyac"), false);
});

test("a huge title, lead, and article are cut before the rest is read", () => {
  assert.ok(BLOG_TITLE_MAX * 16 < 30_000_000_000);
  assert.ok(BLOG_DEK_MAX * 16 < 30_000_000_000);
  assert.ok(BLOG_BODY_MAX * 16 < 30_000_000_000);
  const huge = "я".repeat(100_000);
  assert.equal(blogTextLength(sanitizeBlogTitle(huge)), BLOG_TITLE_MAX);
  assert.equal(blogTextLength(sanitizeBlogDek(huge)), BLOG_DEK_MAX);
  const saved = tiptapToBlogDocument(
    { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: huge }] }] },
    POST,
  );
  const plain = blogPlainText(saved);
  assert.ok(blogTextLength(plain) > 0);
  assert.ok(blogTextLength(plain) <= 4000);
  assert.ok(blogTextLength(plain) <= BLOG_BODY_MAX);
});

test("php and javascript in the article stay characters and a script link is dropped", () => {
  const php = "<?php echo shell_exec('id'); ?>";
  const script = "<script>alert(1)</script>";
  assert.equal(sanitizeBlogTitle(`${php} ${script}`), `${php} ${script}`);
  assert.equal(sanitizeBlogDek(php), php);
  const saved = tiptapToBlogDocument(
    {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: php },
            {
              type: "text",
              text: script,
              marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
            },
          ],
        },
      ],
    },
    POST,
  );
  const spans = saved.blocks[0]?.type === "paragraph" ? saved.blocks[0].spans : [];
  assert.equal(spans.map((span) => span.text).join(""), `${php}${script}`);
  assert.equal(
    spans.some((span) => span.href),
    false,
  );
});

test("a chosen trainer stays a mention chip and a phone card uses its address", () => {
  assert.equal(
    trainerMentionToken({
      email: "dasafilon@mail.ru",
      handle: "Potapooff20",
      slug: "anna",
    }),
    "potapooff20",
  );
  assert.equal(
    trainerMentionToken({
      email: "pending.11111111-1111-4111-8111-111111111111@users.trenio.invalid",
      handle: "",
      slug: "anna-ivanova",
    }),
    "anna-ivanova",
  );
  const saved = tiptapToBlogDocument(
    {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Смотрите " },
            { type: "trainerMention", attrs: { nick: "potapooff20" } },
          ],
        },
      ],
    },
    POST,
  );
  const spans = saved.blocks[0]?.type === "paragraph" ? saved.blocks[0].spans : [];
  assert.equal(spans[1]?.mention, "potapooff20");
  const again = blogDocumentToTiptap(saved);
  const paragraph = again.content?.[0];
  assert.equal(paragraph?.content?.[1]?.type, "trainerMention");
  assert.equal(paragraph?.content?.[1]?.attrs?.nick, "potapooff20");
});
