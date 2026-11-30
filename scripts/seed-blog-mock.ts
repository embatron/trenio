/**
 * Local blog fixtures for trying embeds.
 * Thirty published posts on other trainers, then five on test-trener.
 * Each post has its own cover, a different photo in the text, and one
 * Instagram, Threads, YouTube, and TikTok block. Readers leave comments
 * and the author replies. One test-trener post carries a five-level thread.
 * Re-running replaces only these ids. Refuses any database that is not loopback.
 *
 *   npx tsx --env-file=.env scripts/seed-blog-mock.ts
 */
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { and, asc, eq, inArray, isNotNull, ne } from "drizzle-orm";

import { closeDb, getDb } from "../src/db/index.ts";
import { blogCommentVotes, blogComments, blogPosts } from "../src/db/schema/blog.ts";
import { trainerProfiles } from "../src/db/schema/trainer-profiles.ts";
import { users } from "../src/db/schema/users.ts";
import {
  blogDekFromDocument,
  blogImagePath,
  blogSlugFromTitle,
  readBlogEmbed,
  sanitizeBlogDocument,
  type BlogBlock,
  type BlogDocument,
} from "../src/lib/blog/document.ts";
import { captureBlogRevision } from "../src/lib/blog/revisions.ts";
import { replacePostTags, resolveBlogTags } from "../src/lib/blog/tag-catalog.ts";
import { writeImageSet } from "../src/lib/images/store.ts";

const CACHE = "/tmp/blog-mock";
const PHOTO_IDS = [
  1552242, 1229356, 1954524, 2294361, 4164761, 3837757, 416778, 949126, 1552106, 2261477,
  3253501, 3076509, 3757376, 4753986, 3838389, 4498606, 4720236, 6456300, 6550852, 7674482,
  1552103, 841130, 2827392, 2261482, 3490348, 416809, 931321, 3768916, 2294363, 414029,
  866023, 703012, 136405, 4162449, 6456140, 6551133, 7674484, 4944973, 4397840, 4761352,
  6550861, 6456301, 7675401, 4752861, 4944308, 3837465, 1886487, 1431282,
];

const INSTAGRAM = "https://www.instagram.com/p/Da2wHSPjkB-/";
const THREADS = "https://www.threads.net/@laura.fitwoman/post/DEUWIYQswrN";
const YOUTUBE = "https://www.youtube.com/watch?v=DTt1SXSO5Is";
const TIKTOK = "https://www.tiktok.com/@scout2015/video/6718335390845095173";

const TOPICS = [
  "Разминка, после которой суставы молчат",
  "Что смотреть в чужом ролике до своего подхода",
  "Пауза между подходами, которую не надо сокращать",
  "Первая тренировка после перерыва",
  "Как выбрать вес, не глядя на соседа",
  "Дыхание, когда хочется задержать воздух",
  "Обувь, в которой пятка не болтается",
  "Запись в телефоне вместо чужой программы",
  "Когда крепатура не значит прогресс",
  "Короткий круг дома, если зал закрыт",
  "Плечи, которые сами уходят к ушам",
  "Стойка, с которой начинается удар",
  "Шаг в сторону, а не прыжок вперёд",
  "Вода и полотенце как часть занятия",
  "Что сказать новичку на второй неделе",
  "Лёд, дорожка и почему счёт подождёт",
  "Растяжка, которая не должна звенеть",
  "Спина после рабочего дня",
  "Бег, в котором ещё можно говорить",
  "Корпус, который не заваливается на ударе",
  "Присед до спокойной глубины",
  "Лопатка, которую не надо зажимать",
  "Запястье на одной линии с предплечьем",
  "Темп, в котором техника не разваливается",
  "Вечерняя тренировка без гонки",
  "Как смотреть ролик и не копировать его целиком",
  "Три движения, которые стоит оставить",
  "Почему я не ставлю рекорд на второй неделе",
  "Заминка, после которой хочется вернуться",
  "Обычный зальный день без героизма",
];

const TRAINER_TOPICS = [
  "Первый месяц без рекордов",
  "Ролик, который я показываю до зала",
  "Чужая лента и своя разминка",
  "Что оставить после просмотра",
  "Четыре окна: зал, лента и ролик",
];

function assertLocalDatabase() {
  if (process.env.NODE_ENV === "production") throw new Error("Blog fixtures stay off production.");
  const origin = (process.env.APP_URL ?? "").replace(/\/$/, "");
  if (origin !== "http://trenio.local") {
    throw new Error("Blog fixtures are written only when APP_URL is http://trenio.local.");
  }
  let host = "";
  try {
    host = new URL(process.env.DATABASE_URL ?? "").hostname;
  } catch {
    throw new Error("DATABASE_URL is not a local database URL.");
  }
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
    throw new Error("Blog fixtures are written only on a loopback database.");
  }
}

function postId(series: number, index: number) {
  return `c0ffee00-0000-4000-8000-${String(series * 100 + index).padStart(12, "0")}`;
}

function paragraph(text: string): BlogBlock {
  return { type: "paragraph", spans: [{ text }] };
}

async function photoFile(index: number) {
  const id = PHOTO_IDS[index % PHOTO_IDS.length];
  if (!id) throw new Error(`No photo at ${index}`);
  const file = path.join(CACHE, `${id}.jpg`);
  try {
    const cached = await readFile(file);
    if (cached.length > 20_000) return file;
  } catch {
    /* download */
  }
  await mkdir(CACHE, { recursive: true });
  const response = await fetch(
    `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1400`,
  );
  if (!response.ok) throw new Error(`Photo ${id} returned ${response.status}`);
  await writeFile(file, Buffer.from(await response.arrayBuffer()));
  return file;
}

async function storeShot(postIdValue: string, file: string, alt: string) {
  const name = randomBytes(6).toString("hex");
  const stored = blogImagePath(postIdValue, name);
  await writeImageSet(
    await readFile(file),
    path.join(process.cwd(), "public", stored),
    "attention",
    "later",
  );
  return stored;
}

function documentFor(postIdValue: string, lead: string, photo: { src: string; alt: string }): BlogDocument {
  const urls = [INSTAGRAM, THREADS, YOUTUBE, TIKTOK];
  for (const url of urls) {
    const read = readBlogEmbed(url);
    if (!read.ok) throw new Error(read.message);
  }
  return sanitizeBlogDocument(
    {
      version: 1,
      blocks: [
        paragraph(lead),
        { type: "image", src: photo.src, alt: photo.alt },
        paragraph("Ниже четыре вставки: Instagram, Threads, YouTube и TikTok. Это чужие публичные ролики, чтобы проверить плеер, а не программа на сегодня."),
        { type: "instagram", url: INSTAGRAM },
        { type: "threads", url: THREADS },
        { type: "youtube", url: YOUTUBE },
        { type: "tiktok", url: TIKTOK },
      ],
    },
    postIdValue,
  );
}

function keptEmbeds(document: BlogDocument) {
  return document.blocks.flatMap((block) =>
    block.type === "instagram" || block.type === "threads" || block.type === "youtube" || block.type === "tiktok"
      ? [block.type]
      : [],
  );
}

async function main() {
  assertLocalDatabase();
  process.env.TINIFY_API_KEY = "";
  process.env.TINIFY_API_KEY_FALLBACK = "";
  const db = getDb();
  const trainers = await db
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      ownerUserId: trainerProfiles.ownerUserId,
      firstName: trainerProfiles.firstName,
      sports: trainerProfiles.sports,
      primarySport: trainerProfiles.primarySport,
    })
    .from(trainerProfiles)
    .where(and(
      eq(trainerProfiles.status, "published"),
      isNotNull(trainerProfiles.ownerUserId),
      ne(trainerProfiles.slug, "test-trener"),
    ))
    .orderBy(asc(trainerProfiles.slug))
    .limit(30);
  const owned = trainers.filter((row) => row.ownerUserId);
  if (owned.length < 30) throw new Error(`Need 30 published trainers with an owner, found ${owned.length}.`);

  const [testTrainer] = await db
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      ownerUserId: trainerProfiles.ownerUserId,
      firstName: trainerProfiles.firstName,
      sports: trainerProfiles.sports,
      primarySport: trainerProfiles.primarySport,
    })
    .from(trainerProfiles)
    .where(eq(trainerProfiles.slug, "test-trener"))
    .limit(1);
  if (!testTrainer?.ownerUserId) throw new Error("test-trener has no owner on this database.");

  const catalog = owned.map((trainer, index) => ({
    id: postId(2, index + 1),
    trainer,
    title: TOPICS[index] ?? `Заметка ${index + 1}`,
    at: new Date(Date.UTC(2026, 9, 1 + index, 9, 0, 0)),
  }));
  const own = TRAINER_TOPICS.map((title, index) => ({
    id: postId(3, index + 1),
    trainer: testTrainer,
    title,
    at: new Date(Date.UTC(2026, 10, 10 + index, 9, 0, 0)),
  }));
  const posts = [...catalog, ...own];
  const ids = posts.map((post) => post.id);
  await db.delete(blogPosts).where(inArray(blogPosts.id, ids));
  await Promise.all(
    ids.map((id) => rm(path.join(process.cwd(), "public", "media", "blog", id), { recursive: true, force: true })),
  );

  for (const [index, post] of posts.entries()) {
    const ownerUserId = post.trainer.ownerUserId;
    if (!ownerUserId) throw new Error(`Trainer ${post.trainer.slug} has no owner.`);
    const sport = post.trainer.primarySport ?? post.trainer.sports[0] ?? null;
    const category = sport?.slug || "fitnes";
    const coverFile = await photoFile(index);
    const inlineFile = await photoFile(index + 17);
    const alt = post.title;
    const coverPath = await storeShot(post.id, coverFile, alt);
    const inlinePath = await storeShot(post.id, inlineFile, alt);
    const document = documentFor(
      post.id,
      `${post.title}. Пишу коротко, чтобы на странице было видно фото, текст и четыре плеера, а не ещё одну программу.`,
      { src: inlinePath, alt },
    );
    const embeds = keptEmbeds(document);
    if (embeds.length !== 4) throw new Error(`${post.title} kept ${embeds.join(", ") || "no embeds"}.`);
    if (!document.blocks.some((block) => block.type === "image" && block.src === inlinePath)) {
      throw new Error(`${post.title} lost its photo.`);
    }
    const tags = sport ? await resolveBlogTags([sport.label], ownerUserId, post.id) : [];
    const slug = blogSlugFromTitle(post.title);
    if (!slug) throw new Error(`No slug for ${post.title}`);
    await db.insert(blogPosts).values({
      id: post.id,
      trainerProfileId: post.trainer.id,
      authorUserId: ownerUserId,
      categorySlug: category,
      slug,
      title: post.title,
      dek: blogDekFromDocument(document),
      coverPath,
      body: document,
      status: "published",
      moderationNote: "",
      publishedAt: post.at,
      createdAt: post.at,
      updatedAt: post.at,
    });
    await replacePostTags(post.id, tags);
    await captureBlogRevision(post.id, ownerUserId, "staff");
    console.log(`/blog/${category}/${slug}`);
  }
  const notes = await seedComments(posts);
  console.log(`Local blog fixtures: ${catalog.length} posts, plus ${own.length} on test-trener.`);
  console.log(`Comments ${notes.comments}, replies ${notes.replies}, votes ${notes.votes}.`);
}

const COMMENT_LINES = [
  "Как раз то, с чего я сейчас начинаю. Спасибо, что без рекорда на второй неделе.",
  "Пауза между подходами у меня короче. Попробую оставить полторы минуты.",
  "Ролик посмотрела, но своё движение всё равно другое. Оставлю только темп.",
  "После работы плечи как в заметке. Начну с выдоха, без геройской лопатки.",
  "Колено на лестнице тянет. Стул вместо приседа — понятный первый шаг.",
  "Воду беру, полотенце забываю. На следующее занятие положу его в сумку сразу.",
  "Чужую программу копировать не стала. Записала вес и сколько повторений вышло.",
  "На льду сыну важен шлем, а не счёт. До смены проверю шнурки.",
];

const REPLY_LINES = [
  "Так и держите. Если движение колется в суставе, вес уменьшаем.",
  "Да, пауза здесь важнее скорости. Следующий подход пусть будет спокойным.",
  "Чужой ролик — только пример. Свою запись оставьте короткой.",
  "Острой боли в заметке нет места. Вернитесь к более спокойному варианту.",
];

type FixturePost = {
  id: string;
  title: string;
  at: Date;
  trainer: { ownerUserId: string | null; firstName: string };
};

function commentId(postIndex: number, slot: number) {
  return `c0ffee00-0000-4000-8100-${String(postIndex).padStart(4, "0")}${String(slot).padStart(8, "0")}`;
}

async function seedComments(posts: FixturePost[]) {
  const db = getDb();
  const wanted = [
    ["Андрей", "Вороник"],
    ["Аня", "Шумилова"],
    ["Артём", "Романович"],
    ["Клим", "Кудряшов"],
    ["Фархад", "Ахмеджанов"],
    ["Александра", "Власенко"],
    ["Павел", "Кишкурно"],
    ["Юрий", "Жуковский"],
    ["Сергей", "Овсяников"],
  ] as const;
  const people = await db
    .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
    .from(users)
    .where(eq(users.status, "active"));
  const readers = wanted.flatMap(([first, last]) => {
    const row = people.find((item) => item.firstName === first && (item.lastName ?? "") === last);
    return row ? [{ id: row.id, name: first }] : [];
  });
  if (readers.length < 4) throw new Error("Need at least four local readers for blog comments.");

  type Note = {
    id: string;
    postId: string;
    userId: string;
    authorName: string;
    body: string;
    parentId: string | null;
    at: Date;
  };
  const notes: Note[] = [];
  for (const [index, post] of posts.entries()) {
    const ownerId = post.trainer.ownerUserId;
    if (!ownerId) throw new Error(`Post ${post.title} has no author.`);
    const authorName = post.trainer.firstName.trim() || "Тренер";
    const reader = readers[index % readers.length];
    const other = readers[(index + 3) % readers.length];
    const at = new Date(post.at.getTime() + 3 * 60 * 60 * 1000);
    if (index === 30) {
      const chain = [
        { userId: reader.id, authorName: reader.name, body: "На каком уровне ответов форма ещё открывается? Пишу с первого." },
        { userId: ownerId, authorName, body: "Отвечаю на первый. Ниже можно спуститься ещё на три уровня." },
        { userId: other.id, authorName: other.name, body: "Это третий уровень. Кнопка ответа ещё должна быть." },
        { userId: readers[(index + 5) % readers.length].id, authorName: readers[(index + 5) % readers.length].name, body: "Четвёртый. Отсюда ещё один ответ, и форма закроется." },
        { userId: ownerId, authorName, body: "Пятый уровень. Ответить сюда уже нельзя, новый комментарий пишется под списком." },
      ];
      let parentId: string | null = null;
      chain.forEach((item, slot) => {
        const id = commentId(index, slot);
        notes.push({
          id,
          postId: post.id,
          userId: item.userId,
          authorName: item.authorName,
          body: item.body,
          parentId,
          at: new Date(at.getTime() + slot * 20 * 60 * 1000),
        });
        parentId = id;
      });
      continue;
    }
    const topId = commentId(index, 0);
    notes.push({
      id: topId,
      postId: post.id,
      userId: reader.id,
      authorName: reader.name,
      body: COMMENT_LINES[index % COMMENT_LINES.length],
      parentId: null,
      at,
    });
    notes.push({
      id: commentId(index, 1),
      postId: post.id,
      userId: ownerId,
      authorName,
      body: REPLY_LINES[index % REPLY_LINES.length],
      parentId: topId,
      at: new Date(at.getTime() + 40 * 60 * 1000),
    });
    if (index % 2 === 0) {
      notes.push({
        id: commentId(index, 2),
        postId: post.id,
        userId: other.id,
        authorName: other.name,
        body: COMMENT_LINES[(index + 4) % COMMENT_LINES.length],
        parentId: null,
        at: new Date(at.getTime() + 80 * 60 * 1000),
      });
    }
  }

  for (const note of notes) {
    await db.insert(blogComments).values({
      id: note.id,
      postId: note.postId,
      userId: note.userId,
      authorName: note.authorName,
      body: note.body,
      parentId: note.parentId,
      status: "published",
      createdAt: note.at,
    });
  }

  const votes = notes.flatMap((note, index) => {
    const up = readers[(index + 1) % readers.length];
    const down = readers[(index + 2) % readers.length];
    const rows = [];
    if (up.id !== note.userId) {
      rows.push({ commentId: note.id, userId: up.id, direction: "up" as const });
    }
    if (index % 4 === 0 && down.id !== note.userId && down.id !== up.id) {
      rows.push({ commentId: note.id, userId: down.id, direction: "down" as const });
    }
    return rows;
  });
  if (votes.length > 0) await db.insert(blogCommentVotes).values(votes);
  return {
    comments: notes.length,
    replies: notes.filter((note) => note.parentId).length,
    votes: votes.length,
  };
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDb);
