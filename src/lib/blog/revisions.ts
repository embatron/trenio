import { and, desc, eq, notInArray } from "drizzle-orm";

import { getDb } from "@/db";
import { blogPostRevisions, blogPosts } from "@/db/schema/blog";
import {
  blogSportLabel,
  coverFocusValue,
  readCoverFocus,
  type BlogDocument,
} from "@/lib/blog/document";
import { tagLabelsForPost } from "@/lib/blog/tag-catalog";
import { logCaught, writeLog } from "@/lib/log/logger";

/** How many post-images one article keeps. Older rows are deleted in the same write. */
export const BLOG_REVISION_KEEP = 20;

/** One author sitting in the editor updates the latest row instead of filling the twenty. */
export const BLOG_REVISION_BURST_MS = 10 * 60_000;

export function sameAuthorBurst(
  latest: { source: string; actorUserId: string | null; createdAt: Date } | null,
  actorUserId: string,
  now: number,
) {
  if (!latest || latest.source !== "author" || latest.actorUserId !== actorUserId) return false;
  return now - latest.createdAt.getTime() < BLOG_REVISION_BURST_MS;
}

const FIELDS = [
  ["title", "Заголовок"],
  ["dek", "Короткий текст"],
  ["category", "Вид спорта"],
  ["cover", "Обложка"],
  ["body", "Текст"],
  ["status", "Статус"],
  ["note", "Комментарий модератора"],
] as const;

const LONG_FIELDS = new Set(["body", "dek"]);

const STATUS_LABEL: Record<string, string> = {
  draft: "черновик",
  pending: "на модерации",
  published: "на сайте",
  rejected: "не прошла",
  hidden: "скрыта",
};

export type BlogRevisionChange = {
  key: string;
  label: string;
  before: string;
  after: string;
  long: boolean;
};

const FIELD_LABEL = new Map<string, string>(FIELDS);

function present(value: string | undefined) {
  return (value ?? "").trim();
}

function blankSeed(value: string) {
  return value === "" || value === "черновик";
}

/** Visible differences between two stored snapshots. `previous` null means the older copy was already dropped. */
export function blogRevisionChanges(
  previous: Record<string, string> | null,
  next: Record<string, string>,
): BlogRevisionChange[] {
  if (!previous) return [];
  const creating = Object.keys(previous).length === 0;
  const seen = new Set<string>();
  const keys = [...FIELDS.map(([key]) => key), ...Object.keys(next), ...Object.keys(previous)];
  const changes: BlogRevisionChange[] = [];
  for (const key of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    const before = present(previous[key]);
    const after = present(next[key]);
    if (before === after) continue;
    if (creating && blankSeed(after)) continue;
    changes.push({
      key,
      label: FIELD_LABEL.get(key) ?? key,
      before: creating ? "" : before,
      after,
      long: LONG_FIELDS.has(key),
    });
  }
  return changes;
}

function revisionBody(document: BlogDocument) {
  const parts: string[] = [];
  for (const block of document.blocks) {
    if (block.type === "paragraph" || block.type === "heading" || block.type === "quote") {
      const text = block.spans
        .map((span) => span.text)
        .join("")
        .trim();
      if (text) parts.push(text);
    } else if (block.type === "list") {
      for (const item of block.items) {
        const text = item
          .map((span) => span.text)
          .join("")
          .trim();
        if (text) parts.push(text);
      }
    } else if (block.type === "image") {
      parts.push("Фото");
    } else if (block.type === "gallery") {
      parts.push(`${block.layout === "slider" ? "Слайдер" : "Плитка"}, ${block.images.length}`);
    } else if (block.type === "instagram") {
      parts.push(`Instagram ${block.url}`);
    } else if (block.type === "threads") {
      parts.push(`Threads ${block.url}`);
    } else if (block.type === "youtube") {
      parts.push(`YouTube ${block.url}`);
    } else if (block.type === "tiktok") {
      parts.push(`TikTok ${block.url}`);
    }
  }
  return parts.join("\n");
}

async function snapshotOf(row: {
  id: string;
  title: string;
  dek: string;
  categorySlug: string;
  coverPath: string;
  coverFocus: string;
  body: BlogDocument;
  status: string;
  moderationNote: string;
}) {
  const file = row.coverPath.split("/").pop() ?? "";
  const point = readCoverFocus(row.coverFocus);
  const focus = coverFocusValue(point.x, point.y);
  return {
    title: row.title.trim(),
    dek: row.dek.trim(),
    category:
      (await tagLabelsForPost(row.id)).join(", ") ||
      blogSportLabel(row.categorySlug) ||
      row.categorySlug,
    cover: file && focus !== "50 50" ? `${file} · ${focus}` : file,
    body: revisionBody(row.body),
    status: STATUS_LABEL[row.status] ?? row.status,
    note: row.moderationNote.trim(),
  };
}

function sameSnapshot(left: Record<string, string>, right: Record<string, string>) {
  return FIELDS.every(([key]) => present(left[key]) === present(right[key]));
}

function changedFields(previous: Record<string, string> | null, next: Record<string, string>) {
  if (!previous) {
    return FIELDS.map(([key]) => key).filter((key) => {
      const value = present(next[key]);
      return value !== "" && value !== "черновик";
    });
  }
  return blogRevisionChanges(previous, next).map((change) => change.key);
}

function asRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    record[key] = item == null ? "" : String(item);
  }
  return record;
}

function missingTable(error: unknown) {
  const current = error as { code?: string; cause?: { code?: string }; message?: string };
  if (current.code === "42P01" || current.cause?.code === "42P01") return true;
  return (current.message ?? "").includes("blog_post_revisions");
}

/** Stores the article as it is now, when that picture differs from the previous one. */
export async function captureBlogRevision(
  postId: string,
  actorUserId: string,
  source: "author" | "staff",
) {
  try {
    const db = getDb();
    const [row] = await db.select().from(blogPosts).where(eq(blogPosts.id, postId)).limit(1);
    if (!row || (row.status !== "published" && row.status !== "hidden")) return;
    const snapshot = await snapshotOf(row);
    const [latest] = await db
      .select({
        id: blogPostRevisions.id,
        snapshot: blogPostRevisions.snapshot,
        source: blogPostRevisions.source,
        actorUserId: blogPostRevisions.actorUserId,
        createdAt: blogPostRevisions.createdAt,
      })
      .from(blogPostRevisions)
      .where(eq(blogPostRevisions.postId, postId))
      .orderBy(desc(blogPostRevisions.id))
      .limit(1);
    const previous = latest ? asRecord(latest.snapshot) : null;
    if (previous && sameSnapshot(previous, snapshot)) return;
    const fields = changedFields(previous, snapshot);
    if (source === "author" && latest && sameAuthorBurst(latest, actorUserId, Date.now())) {
      await db
        .update(blogPostRevisions)
        .set({ snapshot })
        .where(eq(blogPostRevisions.id, latest.id));
      void writeLog({
        level: "info",
        domain: "form",
        action: "trainer.blog.revision",
        outcome: "success",
        message: "Статья изменена.",
        actorUserId,
        target: postId,
        route: "/me/blog",
        context: { source, fields },
      });
      return;
    }
    await db.insert(blogPostRevisions).values({
      postId,
      actorUserId,
      source,
      kind: previous ? "update" : "create",
      snapshot,
    });
    void writeLog({
      level: "info",
      domain: "form",
      action: "trainer.blog.revision",
      outcome: "success",
      message: source === "staff" ? "Статья изменена сотрудником." : "Статья изменена.",
      actorUserId,
      target: postId,
      route: source === "staff" ? "/admin/blog" : "/me/blog",
      context: { source, fields },
    });
    const keep = await db
      .select({ id: blogPostRevisions.id })
      .from(blogPostRevisions)
      .where(eq(blogPostRevisions.postId, postId))
      .orderBy(desc(blogPostRevisions.id))
      .limit(BLOG_REVISION_KEEP);
    const ids = keep.map((item) => item.id);
    if (ids.length === 0) return;
    await db
      .delete(blogPostRevisions)
      .where(and(eq(blogPostRevisions.postId, postId), notInArray(blogPostRevisions.id, ids)));
  } catch (error) {
    if (missingTable(error)) return;
    logCaught("form", "trainer.blog.revision", error, { target: postId, actorUserId });
  }
}
