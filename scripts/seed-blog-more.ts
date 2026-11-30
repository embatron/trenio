/**
 * Extra local blog posts from other published trainers, plus comments,
 * replies, and likes. Re-running replaces only these fixture ids.
 *
 *   npx tsx --env-file=.env scripts/seed-blog-more.ts
 *
 * Four posts keep a photo cover. Four have no cover, so the card uses the
 * sport's default picture. This script refuses any database that is not local.
 */
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { and, eq, inArray } from "drizzle-orm";
import { sql } from "drizzle-orm";

import { closeDb, getDb } from "../src/db/index.ts";
import { blogComments, blogPosts, blogVotes } from "../src/db/schema/blog.ts";
import { trainerProfiles } from "../src/db/schema/trainer-profiles.ts";
import { users } from "../src/db/schema/users.ts";
import {
  blogDekFromDocument,
  blogImagePath,
  blogSlugFromTitle,
  sanitizeBlogDocument,
  type BlogDocument,
} from "../src/lib/blog/document.ts";
import { captureBlogRevision } from "../src/lib/blog/revisions.ts";
import { replacePostTags, resolveBlogTags } from "../src/lib/blog/tag-catalog.ts";
import { writeImageSet } from "../src/lib/images/store.ts";

const CACHE = "/tmp/blog-mock";
const PHOTO_IDS = [1552242, 1229356, 1954524, 2294361];

type Post = {
  id: string;
  trainer: string;
  category: string;
  tags: string[];
  title: string;
  at: string;
  photo: boolean;
  paragraphs: string[];
};

const POSTS: Post[] = [
  {
    id: "c0ffee00-0000-4000-8000-000000000101",
    trainer: "ar.boxing.by",
    category: "boks",
    tags: ["Бокс", "Техника"],
    title: "Джеб, который не ломает кисть",
    at: "2026-11-20T09:00:00+03:00",
    photo: true,
    paragraphs: [
      "Джеб кажется лёгким, пока кисть не начинает ныть на следующий день. Я прошу оставить тяжёлый мешок и сначала попасть в лапу так, чтобы кулак пришёл по прямой.",
      "Кулак сжимается в последний момент, не на замахе. Большой палец снаружи, запястье продолжает линию предплечья. Если кисть заламывается вверх, удар лучше не считать.",
      "Вес на первом месяце небольшой. Бинт держит сустав, но не заменяет постановку. Десять точных ударов полезнее пятидесяти, после которых хочется снять перчатку.",
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000102",
    trainer: "swimcoach.alexandra",
    category: "plavanie",
    tags: ["Плавание", "С нуля"],
    title: "Первые 25 метров без паники",
    at: "2026-11-18T09:00:00+03:00",
    photo: true,
    paragraphs: [
      "Первая длина часто срывается не из-за техники, а из-за того, что человек перестаёт выдыхать в воду. Я начинаю у бортика: лицо в воду, длинный выдох, вдох только когда рот над поверхностью.",
      "Доску можно оставить на бортике. Ноги и так умеют держать. Руки нужны, чтобы успевать дышать, а не чтобы плыть быстрее всех в дорожке.",
      "Если в середине бассейна хочется встать, это нормальный первый день. Мы возвращаемся к бортику и снова считаем выдохи, а не метры.",
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000103",
    trainer: "andronik_kickboxing",
    category: "kikboksing",
    tags: ["Кикбоксинг", "Выносливость"],
    title: "Раунд, в котором хватает дыхания",
    at: "2026-11-12T09:00:00+03:00",
    photo: true,
    paragraphs: [
      "На втором раунде чаще кончается не сила, а привычка дышать ртом в паузе и забывать о выдохе на ударе. Я ставлю таймер на две минуты и прошу работать тише, чем хочется.",
      "Выдох совпадает с джебом и с ударом ноги. Вдох короткий, между сериями. Если плечи поднялись к ушам, раунд уже идёт не про технику.",
      "Три таких раунда в неделю меняют дыхание быстрее, чем один героический спарринг до отказа. Спарринг подождёт, пока пауза снова становится паузой.",
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000104",
    trainer: "k.u.d.r.a.s.h.o.v",
    category: "ofp",
    tags: ["ОФП", "Мотивация"],
    title: "Три упражнения, когда зал далеко",
    at: "2026-11-08T09:00:00+03:00",
    photo: true,
    paragraphs: [
      "Командировка и дождь не отменяют движение. Я оставляю человеку три вещи: присед до параллели, отжимание от устойчивой опоры и планку, в которой ещё можно говорить.",
      "Повторений столько, сколько получается чисто. Два круга лучше, чем один, после которого завтра не хочется ничего. Между кругами обычная ходьба по комнате.",
      "Смысл не в том, чтобы заменить зал. Смысл в том, чтобы через четыре дня вернуться в зал без ощущения, что всё начинать заново.",
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000105",
    trainer: "shum_ann",
    category: "lfk",
    tags: ["ЛФК", "Суставы"],
    title: "Колено после паузы: с чего начать",
    at: "2026-11-05T09:00:00+03:00",
    photo: false,
    paragraphs: [
      "После болезни или отпуска колено часто протестует не на приседе, а на лестнице. Я не возвращаю человека сразу к старой программе. Сначала стул, стопа на полу и медленное разгибание без боли в конце.",
      "Опора нужна, пока движение спокойное. Боль острая, с отёком или с ощущением, что колено подворачивается, это повод к врачу, а не к ещё одному подходу.",
      "Две спокойные недели обычно возвращают уверенность. Потом уже можно говорить о шаге, выпаде и о том, какой был вес до паузы.",
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000106",
    trainer: "farkhad_akhmejanau",
    category: "tajskij-boks",
    tags: ["Тайский бокс", "Техника"],
    title: "Лоу-кик: куда ставить стопу",
    at: "2026-10-28T09:00:00+03:00",
    photo: false,
    paragraphs: [
      "Низкий удар ногой срывается, когда опорная стопа смотрит вперёд, а корпус остаётся прямым. Я прошу сначала шагнуть в сторону и развернуть носок опорной ноги наружу.",
      "Голень встречает цель, не подъём. Рука с одноимённой стороны держит баланс у головы, а не болтается. Если после удара вы падаете на партнёра, стопа ещё не на месте.",
      "По мешку хватает медленных повторений. Скорость добавится, когда опора перестанет искать пол в последний момент.",
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000107",
    trainer: "swimcoach.alexandra",
    category: "osanka",
    tags: ["Осанка", "Здоровье"],
    title: "Плечи, которые сами уходят вперёд",
    at: "2026-10-22T09:00:00+03:00",
    photo: false,
    paragraphs: [
      "После рабочего дня плечи часто оказываются ближе к ушам, чем к бёдрам. Я не прошу «расправить спину и держать». Так человек зажимается ещё сильнее и через минуту возвращается в то же положение.",
      "Сначала выдох и плечи вниз, без геройской лопатки. Потом медленный круг руками, в котором не звенит шея. Если звенит, круг меньше.",
      "Пять минут между дорожками в бассейне или между встречами уже меняют вечер. Осанка здесь не поза для фотографии, а способ дышать, не поднимая плечи.",
    ],
  },
  {
    id: "c0ffee00-0000-4000-8000-000000000108",
    trainer: "k.u.d.r.a.s.h.o.v",
    category: "hokkej",
    tags: ["Хоккей", "Для детей"],
    title: "Ребёнок на льду: что проверить до первой смены",
    at: "2026-10-15T09:00:00+03:00",
    photo: false,
    paragraphs: [
      "Первая смена на льду пугает не шайбой, а шнурками и слишком большим шлемом. Я смотрю, чтобы конёк сидел плотно, а подбородок в шлеме не болтался. Всё остальное можно объяснить уже на льду.",
      "Ребёнку достаточно научиться падать на колени и вставать у борта. Гол и обводка подождут. Если после тренировки болит не мышца, а место, где жал конёк, размер меняем до следующей смены.",
      "Родителю на трибуне лучше молчать про счёт. Ребёнок и так слышит лёд. После катка хватает одного вопроса: что сегодня получилось.",
    ],
  },
];

const COMMENT_IDS = [
  "c0ffee00-0000-4000-8000-0000000000c1",
  "c0ffee00-0000-4000-8000-0000000000c2",
  "c0ffee00-0000-4000-8000-0000000000c3",
  "c0ffee00-0000-4000-8000-0000000000c4",
  "c0ffee00-0000-4000-8000-0000000000c5",
  "c0ffee00-0000-4000-8000-0000000000c6",
  "c0ffee00-0000-4000-8000-0000000000c7",
  "c0ffee00-0000-4000-8000-0000000000c8",
];

function assertLocalDatabase() {
  const raw = process.env.DATABASE_URL ?? "";
  let host = "";
  try {
    host = new URL(raw).hostname;
  } catch {
    throw new Error("DATABASE_URL is not a URL");
  }
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
    throw new Error(`Refusing to write blog fixtures on ${host}`);
  }
}

async function photoFile(index: number) {
  const id = PHOTO_IDS[index];
  if (!id) throw new Error(`No photo at ${index}`);
  const file = path.join(CACHE, `${String(index).padStart(2, "0")}.jpg`);
  try {
    const stat = await readFile(file);
    if (stat.length > 20_000) return file;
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

async function main() {
  assertLocalDatabase();
  process.env.TINIFY_API_KEY = "";
  process.env.TINIFY_API_KEY_FALLBACK = "";
  const db = getDb();
  await db.execute(sql`
    ALTER TABLE blog_comments
    ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES blog_comments(id) ON DELETE CASCADE
  `);

  const trainers = await db
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      ownerUserId: trainerProfiles.ownerUserId,
      status: trainerProfiles.status,
    })
    .from(trainerProfiles)
    .where(eq(trainerProfiles.status, "published"));
  const trainerBySlug = new Map(trainers.map((row) => [row.slug, row]));

  const people = await db
    .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
    .from(users);
  const person = (first: string, last = "") => {
    const row = people.find((item) => item.firstName === first && (item.lastName ?? "") === last);
    if (!row) throw new Error(`No local account for ${first} ${last}`.trim());
    return row.id;
  };

  const ids = POSTS.map((post) => post.id);
  await db.delete(blogComments).where(inArray(blogComments.id, COMMENT_IDS));
  await db.delete(blogPosts).where(inArray(blogPosts.id, ids));
  await Promise.all(
    ids.map((id) => rm(path.join(process.cwd(), "public", "media", "blog", id), { recursive: true, force: true })),
  );

  let photo = 0;
  for (const post of POSTS) {
    const trainer = trainerBySlug.get(post.trainer);
    if (!trainer?.ownerUserId) throw new Error(`Published trainer ${post.trainer} is missing`);
    const document = sanitizeBlogDocument(
      {
        version: 1,
        blocks: post.paragraphs.map((text) => ({ type: "paragraph", spans: [{ text }] })),
      } satisfies BlogDocument,
      post.id,
    );
    let coverPath = "";
    if (post.photo) {
      const file = await photoFile(photo);
      photo += 1;
      const name = randomBytes(6).toString("hex");
      coverPath = blogImagePath(post.id, name);
      await writeImageSet(
        await readFile(file),
        path.join(process.cwd(), "public", coverPath),
        "attention",
        "later",
      );
    }
    const slug = blogSlugFromTitle(post.title);
    const when = new Date(post.at);
    const tags = await resolveBlogTags(post.tags, trainer.ownerUserId, post.id);
    const sport = tags.find((tag) => tag.kind === "sport" || tag.kind === "category");
    if (sport?.slug !== post.category) {
      throw new Error(`${post.title} tag is ${sport?.slug ?? "missing"}`);
    }
    await db.insert(blogPosts).values({
      id: post.id,
      trainerProfileId: trainer.id,
      authorUserId: trainer.ownerUserId,
      categorySlug: post.category,
      slug,
      title: post.title,
      dek: blogDekFromDocument(document),
      coverPath,
      body: document,
      status: "published",
      moderationNote: "",
      publishedAt: when,
      createdAt: when,
      updatedAt: when,
    });
    await replacePostTags(post.id, tags);
    await captureBlogRevision(post.id, trainer.ownerUserId, "staff");
    console.log(`${post.photo ? "photo" : "default"}\t/blog/${post.category}/${slug}`);
  }

  const readers = {
    olga: person("Ольга", "Кравцова"),
    pavel: person("Павел", "Мороз"),
    nina: person("Нина", "Белая"),
    gleb: person("Глеб", "Савицкий"),
    katya: person("Катя", "Лисина"),
    igor: person("Игорь", "Панченко"),
  };
  const testTrainer = trainerBySlug.get("test-trener");
  const boxing = trainerBySlug.get("ar.boxing.by");
  const swim = trainerBySlug.get("swimcoach.alexandra");
  if (!testTrainer?.ownerUserId || !boxing?.ownerUserId || !swim?.ownerUserId) {
    throw new Error("Comment authors are missing");
  }

  const firstPost = "c0ffee00-0000-4000-8000-000000000001";
  const notes = [
    {
      id: COMMENT_IDS[0],
      postId: firstPost,
      userId: readers.olga,
      authorName: "Ольга",
      body: "Первый месяц как раз про меня. Присед пока со своим весом, и это уже ощущается.",
      parentId: null,
      at: "2026-11-21T12:00:00+03:00",
    },
    {
      id: COMMENT_IDS[1],
      postId: firstPost,
      userId: testTrainer.ownerUserId,
      authorName: "Тест Тренер",
      body: "Так и держите. К штанге имеет смысл переходить, когда присед без веса спокойный в коленях.",
      parentId: COMMENT_IDS[0],
      at: "2026-11-21T15:00:00+03:00",
    },
    {
      id: COMMENT_IDS[2],
      postId: POSTS[0].id,
      userId: readers.pavel,
      authorName: "Павел",
      body: "После лап кисть спокойная. На мешке пока оставлю лёгкий вес, как вы написали.",
      parentId: null,
      at: "2026-11-21T18:00:00+03:00",
    },
    {
      id: COMMENT_IDS[3],
      postId: POSTS[0].id,
      userId: boxing.ownerUserId,
      authorName: "Артём",
      body: "Да, мешок подождёт. Сначала десять прямых, без завала кисти.",
      parentId: COMMENT_IDS[2],
      at: "2026-11-21T19:00:00+03:00",
    },
    {
      id: COMMENT_IDS[4],
      postId: POSTS[1].id,
      userId: readers.nina,
      authorName: "Нина",
      body: "Выдох в воду оказался самым сложным. Доска и правда была не нужна.",
      parentId: null,
      at: "2026-11-19T11:00:00+03:00",
    },
    {
      id: COMMENT_IDS[5],
      postId: POSTS[1].id,
      userId: swim.ownerUserId,
      authorName: "Александра",
      body: "Если выдох длинный, длина бассейна перестаёт казаться дальней. На следующем занятии добавим руки.",
      parentId: COMMENT_IDS[4],
      at: "2026-11-19T14:00:00+03:00",
    },
    {
      id: COMMENT_IDS[6],
      postId: POSTS[4].id,
      userId: readers.gleb,
      authorName: "Глеб",
      body: "После лестницы колено тянет. Начну со стула, без приседа, как в заметке.",
      parentId: null,
      at: "2026-11-06T10:00:00+03:00",
    },
    {
      id: COMMENT_IDS[7],
      postId: POSTS[7].id,
      userId: readers.katya,
      authorName: "Катя",
      body: "Шлем сыну велик. До первой смены лучше поменять, чем уговаривать его не бояться льда.",
      parentId: null,
      at: "2026-10-16T16:00:00+03:00",
    },
  ];
  await db.insert(blogComments).values(
    notes.map((note) => ({
      id: note.id,
      postId: note.postId,
      userId: note.userId,
      authorName: note.authorName,
      body: note.body,
      parentId: note.parentId,
      status: "published" as const,
      createdAt: new Date(note.at),
    })),
  );

  const likePosts = [
    firstPost,
    POSTS[0].id,
    POSTS[1].id,
    POSTS[2].id,
    POSTS[3].id,
    POSTS[4].id,
    POSTS[7].id,
  ];
  const likeUsers = [readers.olga, readers.pavel, readers.nina, readers.gleb, readers.katya, readers.igor];
  await db
    .delete(blogVotes)
    .where(and(inArray(blogVotes.postId, likePosts), inArray(blogVotes.userId, likeUsers)));
  const likes = likePosts.flatMap((postId, index) =>
    likeUsers.slice(0, (index % 5) + 1).map((userId) => ({
      postId,
      userId,
      kind: "like" as const,
    })),
  );
  await db.insert(blogVotes).values(likes);
  console.log(`comments ${notes.length}, replies ${notes.filter((note) => note.parentId).length}, likes ${likes.length}`);
  await closeDb();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await closeDb();
  process.exit(1);
});
