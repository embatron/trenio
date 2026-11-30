import { randomUUID } from "node:crypto";

import { and, asc, eq, notInArray, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { blogPostTags, blogTags } from "@/db/schema/blog";
import { trainerProfiles } from "@/db/schema/trainer-profiles";
import { AuthError } from "@/lib/auth/errors";
import {
  BLOG_TAG_MAX,
  BLOG_TOPIC_SEEDS,
  plainTrainerText,
  presentTagLabel,
  resolveTagText,
  sharedTopics,
  taxonomyTagSeeds,
  type BlogTagChoice,
  type ResolvedTag,
} from "@/lib/blog/tags";
import { writeLog } from "@/lib/log/logger";
import { listedTrainer } from "@/lib/catalog/unlisted-trainer";

type StoredTag = BlogTagChoice & { sort: number };

function missingTable(error: unknown) {
  const current = error as { code?: string; cause?: { code?: string } };
  return current.code === "42P01" || current.cause?.code === "42P01";
}

async function readTags(): Promise<StoredTag[]> {
  const rows = await getDb()
    .select({
      id: blogTags.id,
      slug: blogTags.slug,
      label: blogTags.label,
      kind: blogTags.kind,
      parentSlug: blogTags.parentSlug,
      sort: blogTags.sort,
    })
    .from(blogTags)
    .orderBy(asc(blogTags.sort), asc(blogTags.label));
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    label: row.label,
    kind: row.kind as BlogTagChoice["kind"],
    parentSlug: row.parentSlug,
    sort: row.sort,
  }));
}

/** Inserts every catalog section and sport. Repeating the install does not add a second row. */
export async function seedTaxonomyTags() {
  const values = taxonomyTagSeeds().map((seed) => ({
    id: randomUUID(),
    slug: seed.slug,
    label: seed.label,
    kind: seed.kind,
    parentSlug: seed.parentSlug,
    sort: seed.sort,
  }));
  await getDb()
    .insert(blogTags)
    .values(values)
    .onConflictDoUpdate({
      target: blogTags.slug,
      set: {
        label: sql`excluded.label`,
        kind: sql`excluded.kind`,
        parentSlug: sql`excluded.parent_slug`,
        sort: sql`excluded.sort`,
      },
    });
}

/** Reads published trainer descriptions and stores the themes that several of them share. */
export async function seedTopicTags() {
  const rows = await getDb()
    .select({
      headline: trainerProfiles.headline,
      bio: trainerProfiles.bio,
      about: trainerProfiles.about,
      pinned: trainerProfiles.pinnedPosts,
    })
    .from(trainerProfiles)
    .where(and(eq(trainerProfiles.status, "published"), listedTrainer(trainerProfiles.slug)));
  const texts = rows.map((row) =>
    plainTrainerText([
      row.headline,
      row.bio,
      ...(row.about ?? []),
      ...(row.pinned ?? []).map((item) => item.caption),
    ]),
  );
  const topics = sharedTopics(texts);
  await getDb()
    .delete(blogTags)
    .where(
      topics.length === 0
        ? eq(blogTags.kind, "topic")
        : and(
            eq(blogTags.kind, "topic"),
            notInArray(
              blogTags.slug,
              topics.map((topic) => topic.slug),
            ),
          ),
    );
  if (topics.length === 0) return 0;
  await getDb()
    .insert(blogTags)
    .values(
      topics.map((topic) => ({
        id: randomUUID(),
        slug: topic.slug,
        label: topic.label,
        kind: "topic" as const,
        parentSlug: "",
        sort: 100000 + BLOG_TOPIC_SEEDS.findIndex((item) => item.slug === topic.slug),
      })),
    )
    .onConflictDoUpdate({
      target: blogTags.slug,
      set: {
        label: sql`excluded.label`,
        parentSlug: sql`excluded.parent_slug`,
        sort: sql`excluded.sort`,
      },
    });
  return topics.length;
}

export async function installBlogTags() {
  await seedTaxonomyTags();
  const topics = await seedTopicTags();
  await getDb().execute(sql`
    insert into blog_post_tags (post_id, tag_id, position)
    select p.id, t.id, 0
    from blog_posts p
    join blog_tags t on t.slug = p.category_slug
    where p.category_slug <> ''
    on conflict do nothing
  `);
  return { taxonomy: taxonomyTagSeeds().length, topics };
}

function toChoice(row: StoredTag): BlogTagChoice {
  return {
    id: row.id,
    slug: row.slug,
    label: presentTagLabel(row.label),
    kind: row.kind,
    parentSlug: row.parentSlug,
  };
}

/** Sections, sports, and dictionary themes. Author tags stay out until a post uses them. */
export async function listBlogTagCatalog(): Promise<BlogTagChoice[]> {
  try {
    const rows = await readTags();
    if (!rows.some((row) => row.kind === "category")) {
      await seedTaxonomyTags();
      return (await readTags()).filter((row) => row.kind !== "author").map(toChoice);
    }
    return rows.filter((row) => row.kind !== "author").map(toChoice);
  } catch (error) {
    if (missingTable(error)) return [];
    throw error;
  }
}

export async function listPostTags(postId: string, categorySlug = ""): Promise<BlogTagChoice[]> {
  try {
    const rows = await getDb()
      .select({
        id: blogTags.id,
        slug: blogTags.slug,
        label: blogTags.label,
        kind: blogTags.kind,
        parentSlug: blogTags.parentSlug,
        position: blogPostTags.position,
      })
      .from(blogPostTags)
      .innerJoin(blogTags, eq(blogTags.id, blogPostTags.tagId))
      .where(eq(blogPostTags.postId, postId))
      .orderBy(asc(blogPostTags.position));
    if (rows.length > 0) {
      return rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        label: presentTagLabel(row.label),
        kind: row.kind as BlogTagChoice["kind"],
        parentSlug: row.parentSlug,
      }));
    }
    if (!categorySlug) return [];
    const [fallback] = await getDb()
      .select({
        id: blogTags.id,
        slug: blogTags.slug,
        label: blogTags.label,
        kind: blogTags.kind,
        parentSlug: blogTags.parentSlug,
      })
      .from(blogTags)
      .where(eq(blogTags.slug, categorySlug))
      .limit(1);
    return fallback
      ? [
          {
            id: fallback.id,
            slug: fallback.slug,
            label: presentTagLabel(fallback.label),
            kind: fallback.kind as BlogTagChoice["kind"],
            parentSlug: fallback.parentSlug,
          },
        ]
      : [];
  } catch (error) {
    if (missingTable(error)) return [];
    throw error;
  }
}

export async function tagLabelsForPost(postId: string) {
  const tags = await listPostTags(postId);
  return tags.map((tag) => tag.label);
}

async function insertAuthorTag(resolved: ResolvedTag, actorUserId: string, postId: string) {
  const db = getDb();
  let slug = resolved.slug;
  for (let attempt = 2; attempt < 20; attempt += 1) {
    const [taken] = await db
      .select({
        id: blogTags.id,
        slug: blogTags.slug,
        label: blogTags.label,
        kind: blogTags.kind,
        parentSlug: blogTags.parentSlug,
      })
      .from(blogTags)
      .where(eq(blogTags.slug, slug))
      .limit(1);
    if (!taken) break;
    slug = `${resolved.slug}-${attempt}`.slice(0, 60);
  }
  const id = randomUUID();
  await db.insert(blogTags).values({
    id,
    slug,
    label: resolved.label,
    kind: "author",
    parentSlug: "",
    sort: resolved.sort,
  });
  void writeLog({
    level: "info",
    domain: "form",
    action: "trainer.blog.tag",
    outcome: "success",
    message: `Новый тег «${resolved.label}».`,
    actorUserId,
    target: postId,
    route: "/me/blog",
  });
  return { id, slug, label: resolved.label, kind: "author" as const, parentSlug: "" };
}

/** Turns the author's chip labels into rows. A label that is not there yet is inserted. */
export async function resolveBlogTags(
  labels: string[],
  actorUserId: string,
  postId: string,
): Promise<BlogTagChoice[]> {
  if (labels.length > BLOG_TAG_MAX) {
    throw new AuthError(`У статьи не больше ${BLOG_TAG_MAX} тегов.`, "VALIDATION");
  }
  try {
    await seedTaxonomyTags();
  } catch (error) {
    if (missingTable(error)) return [];
    throw error;
  }
  const stored = await readTags();
  const bySlug = new Map(stored.map((row) => [row.slug, row]));
  const chosen: BlogTagChoice[] = [];
  const seen = new Set<string>();
  for (const raw of labels) {
    const resolved = resolveTagText(raw);
    if (!resolved) throw new AuthError("Тег слишком короткий.", "VALIDATION");
    if (seen.has(resolved.slug)) continue;
    seen.add(resolved.slug);
    const existing = bySlug.get(resolved.slug);
    if (existing) {
      chosen.push(toChoice(existing));
      continue;
    }
    const [byLabel] = stored.filter(
      (row) => row.label.toLowerCase() === resolved.label.toLowerCase(),
    );
    if (byLabel) {
      if (seen.has(byLabel.slug)) continue;
      seen.add(byLabel.slug);
      chosen.push(toChoice(byLabel));
      continue;
    }
    const created = await insertAuthorTag(resolved, actorUserId, postId);
    chosen.push(created);
    bySlug.set(created.slug, { ...created, sort: resolved.sort });
  }
  if (chosen.length > BLOG_TAG_MAX) {
    throw new AuthError(`У статьи не больше ${BLOG_TAG_MAX} тегов.`, "VALIDATION");
  }
  return chosen;
}

export async function replacePostTags(postId: string, tags: BlogTagChoice[]) {
  try {
    const db = getDb();
    await db.delete(blogPostTags).where(eq(blogPostTags.postId, postId));
    if (tags.length === 0) return;
    await db.insert(blogPostTags).values(
      tags.map((tag, position) => ({
        postId,
        tagId: tag.id,
        position,
      })),
    );
  } catch (error) {
    if (missingTable(error)) return;
    throw error;
  }
}
