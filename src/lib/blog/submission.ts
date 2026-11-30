import { sanitizeBlogDek, sanitizeBlogDocument, sanitizeBlogTitle } from "@/lib/blog/document";
import type { BlogDocument } from "@/lib/blog/document";
import type { BlogTagChoice, BlogTagKind } from "@/lib/blog/tags";

export type BlogReviewState = "editing" | "pending" | "rejected";

/** The author's next version of a published article. The live columns stay as they are. */
export type BlogWorkingCopy = {
  state: BlogReviewState;
  note: string;
  title: string;
  dek: string;
  coverPath: string;
  coverFocus: string;
  categorySlug: string;
  slug: string;
  body: BlogDocument;
  tags: BlogTagChoice[];
};

const STATES = new Set<BlogReviewState>(["editing", "pending", "rejected"]);
const KINDS = new Set<BlogTagKind>(["category", "sport", "topic", "author"]);

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function tagsOf(value: unknown): BlogTagChoice[] {
  if (!Array.isArray(value)) return [];
  const tags: BlogTagChoice[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.slug !== "string" || typeof row.label !== "string")
      continue;
    if (typeof row.kind !== "string" || !KINDS.has(row.kind as BlogTagKind)) continue;
    tags.push({
      id: row.id,
      slug: row.slug,
      label: row.label,
      kind: row.kind as BlogTagKind,
      parentSlug: typeof row.parentSlug === "string" ? row.parentSlug : "",
    });
    if (tags.length >= 7) break;
  }
  return tags;
}

/** Reads a stored working copy. A broken payload is no copy. */
export function readBlogSubmission(value: unknown, postId = ""): BlogWorkingCopy | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (typeof row.state !== "string" || !STATES.has(row.state as BlogReviewState)) return null;
  if (!row.body || typeof row.body !== "object") return null;
  const slug = text(row.slug, 60).toLowerCase();
  return {
    state: row.state as BlogReviewState,
    note: text(row.note, 500),
    title: sanitizeBlogTitle(text(row.title, 400)),
    dek: sanitizeBlogDek(text(row.dek, 2000)),
    coverPath: text(row.coverPath, 300),
    coverFocus: text(row.coverFocus, 7) || "50 50",
    categorySlug: text(row.categorySlug, 40).toLowerCase(),
    slug: /^[a-z0-9-]*$/.test(slug) ? slug : "",
    body: sanitizeBlogDocument(row.body, postId),
    tags: tagsOf(row.tags),
  };
}

/** A published article keeps its public text unless the author takes it down. */
export function publishedEditKeepsLive(status: string, intent: "save" | "publish" | "unpublish") {
  return status === "published" && intent !== "unpublish";
}
