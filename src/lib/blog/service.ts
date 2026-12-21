import { randomBytes, randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import path from "node:path";

import { and, asc, count, desc, eq, exists, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";

import { consumeRateLimit } from "@/auth/rate-limit";
import type { SessionUser } from "@/auth/service";
import { getDb } from "@/db";
import {
  blogCommentReports,
  blogComments,
  blogCommentVotes,
  blogPostTags,
  blogPostViews,
  blogPosts,
  blogTags,
  blogVotes,
} from "@/db/schema/blog";
import { catalogProfiles } from "@/db/schema/catalog-profiles";
import { clubBranches } from "@/db/schema/club-branches";
import { clubMemberships } from "@/db/schema/club-memberships";
import { trainerProfiles } from "@/db/schema/trainer-profiles";
import { users } from "@/db/schema/users";
import { alias } from "drizzle-orm/pg-core";
import { assertStaff } from "@/lib/admin/access";
import { AuthError } from "@/lib/auth/errors";
import { displayAccountLogin } from "@/lib/auth/login-name";
import { hasAnyRole, isStaff } from "@/lib/auth/roles";
import type { UserRole } from "@/lib/auth/types";
import { contactClickIgnored } from "@/lib/catalog/trainer-contact-clicks";
import { trainerAccountReady } from "@/lib/catalog/trainer-verified";
import { publishedAuthorSlug } from "@/lib/catalog/trainer-reviews";
import { joinTrainerName } from "@/lib/catalog/trainer-name";
import { isUnlistedTrainer } from "@/lib/catalog/unlisted-trainer";
import { trainerSportRoles, withCurrentSportLabel } from "@/lib/catalog/sport-taxonomy";
import { reviewPlainText, reviewTextLength } from "@/lib/catalog/review-html";
import { logCaught } from "@/lib/log/logger";
import { syncCommentNotice, syncPublishedPostMentions } from "@/lib/notices/service";
import { notifyStaffAboutReport } from "@/lib/messages/notify";
import { REPORT_COMMENT_MAX_LENGTH, REPORT_REASONS } from "@/lib/messages/schemas";
import { minskToday } from "@/lib/catalog/trainer-periods";
import { visitorId } from "@/lib/catalog/trainer-visitor";
import { visitCountsAsNew } from "@/lib/catalog/visit-repeat";
import { visitSource } from "@/lib/catalog/visit-source";
import { blogArticlePath, blogPreviewNote } from "@/lib/blog/preview";
import { captureBlogRevision } from "@/lib/blog/revisions";
import {
  publishedEditKeepsLive,
  readBlogSubmission,
  type BlogReviewState,
  type BlogWorkingCopy,
} from "@/lib/blog/submission";
import { listPostTags, replacePostTags, resolveBlogTags } from "@/lib/blog/tag-catalog";
import { CLUB_PATH_SLUG } from "@/lib/clubs/model";
import { presentTagLabel, type BlogTagChoice } from "@/lib/blog/tags";
import { blogMentionName, type BlogMention } from "@/lib/blog/mention-suggest";
import { removeImageSet, writeImageSet } from "@/lib/images/store";
import {
  applyBlogMentions,
  coverFocusValue,
  readCoverFocus,
  blogAuthorKey,
  blogAuthorLabel,
  blogMentionNicksIn,
  documentMentionNicks,
  trainerMentionToken,
  blogAuthorPath,
  blogCategoryChoices,
  blogImagePath,
  blogPlainText,
  blogTextLength,
  BLOG_COMMENT_INPUT_CAP,
  blogRootReserved,
  blogSectionSlug,
  blogSlugFromTitle,
  blogSportLabel,
  clipBlogText,
  EMPTY_BLOG_DOCUMENT,
  isOwnBlogImage,
  readBlogImage,
  publishBlockReason,
  sanitizeBlogComment,
  sanitizeBlogDek,
  sanitizeBlogDocument,
  sanitizeBlogTitle,
  tiptapToBlogDocument,
  type BlogCategoryChoice,
  type BlogDocument,
} from "@/lib/blog/document";
import { BLOG_COMMENT_IMAGE_TYPE, sniffCommentImage } from "@/lib/blog/comment-image";
import { removeCommentImage, writeCommentImage } from "@/lib/blog/comment-image-store";
import { decodeAttachmentDataUrl, ATTACHMENT_UNREADABLE } from "@/lib/messages/attachments";
import { imageDecodes } from "@/lib/messages/attachment-store";

export type BlogStatus = "draft" | "pending" | "published" | "rejected" | "hidden";

export type BlogTile = {
  id: string;
  title: string;
  lead: string;
  coverPath: string;
  coverFocus: string;
  categorySlug: string;
  categoryLabel: string;
  slug: string;
  status: BlogStatus;
  publishedAt: string | null;
  createdAt: string;
  authorNick: string;
  authorAvatar: string;
  trainerPhoto: string;
  authorKey: string;
  authorPath: string;
  trainerSlug: string;
  clubSlug: string;
  usefulCount: number;
  likeCount: number;
  commentCount: number;
  viewCount: number;
  path: string | null;
  review: BlogReviewState | "";
  /** Staff note on the author's own row. Empty on a public tile. */
  decisionNote?: string;
  /** The author has no mailbox, so the decision stays on this row. */
  mailHere?: boolean;
};

export type OwnBlogPost = {
  id: string;
  title: string;
  dek: string;
  coverPath: string;
  coverFocus: string;
  categorySlug: string;
  slug: string;
  status: BlogStatus;
  document: BlogDocument;
  publishedAt: string | null;
  updatedAt: string;
  choices: BlogCategoryChoice[];
  path: string | null;
  confirmed: boolean;
  pagePublished: boolean;
  usefulCount: number;
  likeCount: number;
  commentCount: number;
  viewCount: number;
  moderationNote: string;
  tags: BlogTagChoice[];
  submission: BlogReviewState | "";
};

export type BlogAuthorCard = {
  nick: string;
  label: string;
  trainerSlug: string;
  clubSlug: string;
  postCount: number;
  practice: string;
  mentionNick: string;
  city: string;
  about: string;
  photo: string;
  trusted: boolean;
};

export type BlogCommentView = {
  id: string;
  authorNick: string;
  avatarPath: string;
  authorSlug: string;
  body: string;
  image: boolean;
  createdAt: string;
  mine: boolean;
  removed: boolean;
  parentId: string | null;
  upCount: number;
  downCount: number;
  viewerVote: "up" | "down" | null;
};

export type BlogThemeCount = {
  slug: string;
  label: string;
  count: number;
};

export type BlogAuthorFace = {
  firstName: string;
  lastName: string;
  nick: string;
  about: string;
  avatarPath: string;
};

export type BlogArticle = BlogTile & {
  dek: string;
  document: BlogDocument;
  mentions: BlogMention[];
  comments: BlogCommentView[];
  authorFace: BlogAuthorFace;
  viewerUseful: boolean;
  viewerLike: boolean;
  viewerStaff: boolean;
  viewerOwner: boolean;
  signedIn: boolean;
  tags: BlogTagChoice[];
  reviewing: boolean;
  /** Confirmed account on a verified card. The write button stays quiet until this is true. */
  authorTrusted: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clubAuthor = alias(catalogProfiles, "club_author");

let clubBlogReady = false;

/** A club article points at the club. The trainer column stays for a trainer article. */
async function ensureClubBlogAuthor() {
  if (clubBlogReady) return;
  const db = getDb();
  await db.execute(sql`ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS club_profile_id uuid REFERENCES catalog_profiles(id) ON DELETE CASCADE`);
  await db.execute(sql`ALTER TABLE blog_posts ALTER COLUMN trainer_profile_id DROP NOT NULL`);
  await db.execute(sql`
    DO $$ BEGIN
      ALTER TABLE blog_posts ADD CONSTRAINT blog_posts_one_author CHECK (
        (trainer_profile_id IS NOT NULL AND club_profile_id IS NULL)
        OR (trainer_profile_id IS NULL AND club_profile_id IS NOT NULL)
      );
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$
  `);
  clubBlogReady = true;
}
const CATEGORY = /^[a-z0-9-]{1,40}$/;

function iso(value: Date | null) {
  return value ? value.toISOString() : null;
}

function leadOf(title: string, dek: string, document: BlogDocument) {
  const shown = dek.trim() || blogPlainText(document).replace(/\s+/g, " ").trim();
  return clipBlogText(shown || title, 180);
}

function publicPath(status: BlogStatus, category: string, slug: string) {
  if (status !== "published") return null;
  return blogArticlePath(category, slug);
}

function reviewMark(status: string, value: unknown): BlogReviewState | "" {
  if (status !== "published") return "";
  return readBlogSubmission(value)?.state ?? "";
}

type CountRow = { useful: number; like: number; comments: number; views: number };

function missingTable(error: unknown) {
  return Boolean(
    error &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: string }).code === "42P01",
  );
}

async function countsFor(ids: string[]) {
  const map = new Map<string, CountRow>();
  for (const id of ids) map.set(id, { useful: 0, like: 0, comments: 0, views: 0 });
  if (ids.length === 0) return map;
  const db = getDb();
  const views = await db
    .select({ postId: blogPostViews.postId, total: count() })
    .from(blogPostViews)
    .where(inArray(blogPostViews.postId, ids))
    .groupBy(blogPostViews.postId)
    .catch((error: unknown) => {
      if (missingTable(error)) return [];
      throw error;
    });
  for (const row of views) {
    const item = map.get(row.postId);
    if (item) item.views = Number(row.total) || 0;
  }
  const [votes, comments] = await Promise.all([
    db
      .select({
        postId: blogVotes.postId,
        total: sql<number>`count(distinct ${blogVotes.userId})`,
      })
      .from(blogVotes)
      .where(and(inArray(blogVotes.postId, ids), isNotNull(blogVotes.userId)))
      .groupBy(blogVotes.postId),
    db
      .select({ postId: blogComments.postId, total: count() })
      .from(blogComments)
      .where(
        and(
          inArray(blogComments.postId, ids),
          inArray(blogComments.status, ["published", "removed"]),
        ),
      )
      .groupBy(blogComments.postId),
  ]);
  for (const row of votes) {
    const item = map.get(row.postId);
    if (!item) continue;
    item.like = Number(row.total) || 0;
  }
  for (const row of comments) {
    const item = map.get(row.postId);
    if (item) item.comments = Number(row.total) || 0;
  }
  return map;
}

type JoinedPost = {
  id: string;
  title: string;
  dek: string;
  coverPath: string;
  coverFocus: string;
  categorySlug: string;
  slug: string;
  status: BlogStatus;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  body?: BlogDocument;
  authorUserId: string;
  email: string;
  phone: string | null;
  firstName: string;
  lastName: string;
  trainerSlug: string;
  trainerStatus: string;
  clubSlug: string;
  handle: string;
  moderationNote: string;
  trainerAvatar: string;
  trainerPhotos: string[] | null;
  accountAvatar: string;
};

function cleanPhoto(path: string | null | undefined) {
  return (path ?? "").trim().split("?")[0];
}

function practiceLine(sports: Array<{ slug: string; label: string }>) {
  const parts = trainerSportRoles(sports.map((sport) => withCurrentSportLabel(sport)))
    .map((role) => {
      if (!role.lead) return role.text.trim();
      return role.po ? `${role.lead} по ${role.text}` : `${role.lead} ${role.text}`;
    })
    .map((line) => line.trim())
    .filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} и ${parts[parts.length - 1]}`;
}

function aboutSnippet(bio: string, about: string[], limit = 220) {
  const raw =
    bio.trim() ||
    about
      .map((item) => item.trim())
      .filter(Boolean)
      .join(" ");
  const plain = reviewPlainText(raw).replace(/\s+/g, " ").trim();
  if (!plain) return "";
  const clipped = clipBlogText(plain, limit);
  if (clipped.length >= plain.length) return clipped;
  return `${clipped.replace(/[.,;:\s]+$/u, "")}…`;
}

function articleAuthor(row: {
  email: string;
  handle: string;
  firstName: string;
  lastName: string;
  trainerSlug: string;
  bio: string;
  about: string[] | null;
  avatarPath: string;
  photos: string[] | null;
  accountAvatar: string;
}): BlogAuthorFace {
  const author = blogAuthorKey({
    email: row.email,
    handle: row.handle,
    personName: joinTrainerName(row.firstName, row.lastName),
    trainerSlug: row.trainerSlug,
  });
  const photo = (
    (row.photos ?? []).find((item) => item.trim()) ||
    row.avatarPath ||
    row.accountAvatar ||
    ""
  ).split("?")[0];
  return {
    firstName: row.firstName.trim(),
    lastName: row.lastName.trim(),
    nick: author.mentionNick,
    about: aboutSnippet(row.bio ?? "", row.about ?? []),
    avatarPath: photo,
  };
}

function tileFrom(row: JoinedPost, counts: CountRow, assigned?: AuthorRow): BlogTile {
  const categoryLabel = blogSportLabel(row.categorySlug) || row.categorySlug;
  const author = blogAuthorKey({
    email: row.email,
    handle: row.handle,
    personName: joinTrainerName(row.firstName, row.lastName),
    trainerSlug: row.trainerSlug,
  });
  const nick = assigned?.nick || author.nick;
  return {
    id: row.id,
    title: row.title || "Без названия",
    lead: leadOf(row.title, row.dek, row.body ?? EMPTY_BLOG_DOCUMENT),
    coverPath: row.coverPath,
    coverFocus: row.coverFocus || "50 50",
    categorySlug: row.categorySlug,
    categoryLabel,
    slug: row.slug,
    status: row.status,
    publishedAt: iso(row.publishedAt),
    createdAt: row.createdAt.toISOString(),
    authorNick: assigned?.label || author.label,
    authorAvatar: cleanPhoto(row.accountAvatar),
    trainerPhoto: cleanPhoto((row.trainerPhotos ?? []).find((item) => item.trim()) || row.trainerAvatar),
    authorKey: nick,
    authorPath: blogAuthorPath(nick),
    trainerSlug: row.trainerSlug && row.trainerStatus === "published" && !row.clubSlug ? row.trainerSlug : "",
    clubSlug: row.clubSlug && row.trainerStatus === "published" ? row.clubSlug : "",
    usefulCount: counts.useful,
    likeCount: counts.like,
    commentCount: counts.comments,
    viewCount: counts.views,
    path: publicPath(row.status, row.categorySlug, row.slug),
    review: "",
  };
}

const postSelect = {
  id: blogPosts.id,
  title: blogPosts.title,
  dek: blogPosts.dek,
  coverPath: blogPosts.coverPath,
  coverFocus: blogPosts.coverFocus,
  categorySlug: blogPosts.categorySlug,
  slug: blogPosts.slug,
  status: blogPosts.status,
  publishedAt: blogPosts.publishedAt,
  createdAt: blogPosts.createdAt,
  updatedAt: blogPosts.updatedAt,
  authorUserId: blogPosts.authorUserId,
  email: users.email,
  phone: users.phone,
  firstName: sql<string>`coalesce(${trainerProfiles.firstName}, ${clubBranches.name}, '')`,
  lastName: sql<string>`coalesce(${trainerProfiles.lastName}, '')`,
  trainerSlug: sql<string>`coalesce(${trainerProfiles.slug}, '')`,
  trainerStatus: sql<string>`coalesce(${trainerProfiles.status}::text, ${clubAuthor.status}::text, '')`,
  clubSlug: sql<string>`coalesce(${clubAuthor.slug}, '')`,
  handle: sql<string>`coalesce(${trainerProfiles.instagramHandle}, '')`,
  moderationNote: blogPosts.moderationNote,
  trainerAvatar: sql<string>`coalesce(${trainerProfiles.avatarPath}, ${clubBranches.logoPath}, '')`,
  trainerPhotos: trainerProfiles.photos,
  accountAvatar: users.avatarPath,
};

/** List rows keep the working-copy status and title. The article text stays in the editor. */
const submissionForList = sql<BlogWorkingCopy | null>`case
  when ${blogPosts.submission} is null then null
  else (${blogPosts.submission} - 'body') || jsonb_build_object('body', jsonb_build_object('version', 1, 'blocks', '[]'::jsonb))
end`;

async function tilesFrom(rows: JoinedPost[]) {
  const counts = await countsFor(rows.map((row) => row.id));
  const authors = new Map((await loadAuthors()).map((author) => [author.userId, author]));
  return rows.map((row) =>
    tileFrom(
      row,
      counts.get(row.id) ?? { useful: 0, like: 0, comments: 0, views: 0 },
      authors.get(row.authorUserId),
    ),
  );
}

async function ownedProfile(userId: string) {
  const rows = await getDb()
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      status: trainerProfiles.status,
      sports: trainerProfiles.sports,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
    })
    .from(trainerProfiles)
    .where(and(eq(trainerProfiles.ownerUserId, userId), ne(trainerProfiles.createdSource, "branch_created")));
  return rows.find((row) => row.status === "published") ?? rows[0] ?? null;
}

async function ownedClub(userId: string) {
  const rows = await getDb()
    .select({
      id: clubBranches.profileId,
      slug: catalogProfiles.slug,
      status: catalogProfiles.status,
      name: clubBranches.name,
      sports: clubBranches.sports,
    })
    .from(clubMemberships)
    .innerJoin(clubBranches, eq(clubBranches.profileId, clubMemberships.profileId))
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(and(
      eq(clubMemberships.userId, userId),
      eq(clubMemberships.status, "active"),
      inArray(clubMemberships.role, ["owner", "manager"]),
    ));
  return rows.find((row) => row.status === "published") ?? rows[0] ?? null;
}

async function authorPage(userId: string) {
  const trainer = await ownedProfile(userId);
  if (trainer) return { status: trainer.status, sports: trainer.sports };
  const club = await ownedClub(userId);
  if (!club) return null;
  return { status: club.status, sports: club.sports };
}

function assertTrainer(user: SessionUser) {
  if (!hasAnyRole(user.roles, ["trainer", "club"])) {
    throw new AuthError("Блог доступен тренеру и клубу.", "FORBIDDEN");
  }
}

async function ownRow(userId: string, postId: string) {
  const [row] = await getDb()
    .select()
    .from(blogPosts)
    .where(and(eq(blogPosts.id, postId), eq(blogPosts.authorUserId, userId)))
    .limit(1);
  return row ?? null;
}

async function freeSlug(category: string, preferred: string, postId: string) {
  const base = preferred || "post";
  let slug = base.slice(0, 60);
  for (let n = 2; n < 40; n += 1) {
    const [hit] = await getDb()
      .select({ id: blogPosts.id })
      .from(blogPosts)
      .where(
        and(
          eq(blogPosts.categorySlug, category),
          eq(blogPosts.slug, slug),
          ne(blogPosts.id, postId),
          inArray(blogPosts.status, ["published", "hidden"]),
        ),
      )
      .limit(1);
    if (!hit && !(category === "" && blogRootReserved(slug))) return slug;
    const suffix = `-${n}`;
    slug = `${base.slice(0, 60 - suffix.length)}${suffix}`;
  }
  throw new AuthError("Не удалось подобрать адрес статьи.", "VALIDATION");
}

function mediaFile(postId: string, stored: string) {
  if (!isOwnBlogImage(stored, postId)) return null;
  return path.join(process.cwd(), "public", stored);
}

export async function createOwnBlogDraft(user: SessionUser) {
  assertTrainer(user);
  await ensureClubBlogAuthor();
  const trainer = await ownedProfile(user.id);
  const club = trainer ? null : await ownedClub(user.id);
  if (!trainer && !club) throw new AuthError("Сначала создайте страницу.", "VALIDATION");
  const id = randomUUID();
  await getDb().insert(blogPosts).values({
    id,
    trainerProfileId: trainer?.id ?? null,
    clubProfileId: club?.id ?? null,
    authorUserId: user.id,
    body: EMPTY_BLOG_DOCUMENT,
  });
  return { id };
}

export async function listOwnBlogPosts(
  user: SessionUser,
): Promise<{ tiles: BlogTile[]; authorNick: string }> {
  assertTrainer(user);
  await ensureClubBlogAuthor();
  const rows = await getDb()
    .select({ ...postSelect, submission: submissionForList })
    .from(blogPosts)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, blogPosts.trainerProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, blogPosts.clubProfileId))
    .leftJoin(clubAuthor, eq(clubAuthor.id, blogPosts.clubProfileId))
    .innerJoin(users, eq(users.id, blogPosts.authorUserId))
    .where(eq(blogPosts.authorUserId, user.id))
    .orderBy(desc(blogPosts.updatedAt));
  const built = await tilesFrom(rows);
  const tiles = built.map((tile, index) => {
    const row = rows[index];
    const copy = row?.status === "published" ? readBlogSubmission(row.submission, row.id) : null;
    const note = (copy?.state === "rejected" ? copy.note : (row?.moderationNote ?? "")).trim();
    const waiting =
      row?.status === "pending" ||
      row?.status === "rejected" ||
      copy?.state === "pending" ||
      copy?.state === "rejected";
    let decisionNote = "";
    if (row?.status === "rejected" && note) decisionNote = note;
    else if (copy?.state === "rejected" && note) {
      decisionNote = `На сайте прежняя статья. Эти изменения не прошли модерацию: ${note}`;
    }
    return {
      ...tile,
      review: reviewMark(row?.status ?? "", row?.submission),
      decisionNote,
      mailHere: !user.emailVerified && Boolean(waiting),
    };
  });
  const assigned = (await loadAuthors()).find((author) => author.userId === user.id);
  let authorNick = assigned?.nick || tiles.find((tile) => tile.authorKey)?.authorKey || "";
  if (!authorNick) {
    const profile = await ownedProfile(user.id);
    const club = profile ? null : await ownedClub(user.id);
    const personName = profile
      ? joinTrainerName(profile.firstName, profile.lastName)
      : club?.name ?? "";
    const pageSlug = profile?.slug || club?.slug || "";
    if (personName || pageSlug) {
      authorNick = blogAuthorKey({
        email: user.email,
        personName,
        trainerSlug: pageSlug,
      }).nick;
    }
  }
  return { tiles, authorNick };
}

export async function getOwnBlogPost(
  user: SessionUser,
  postId: string,
): Promise<OwnBlogPost | null> {
  assertTrainer(user);
  await ensureClubBlogAuthor();
  if (!UUID.test(postId)) return null;
  const profile = await authorPage(user.id);
  const row = await ownRow(user.id, postId);
  if (!row || !profile) return null;
  const working = row.status === "published" ? readBlogSubmission(row.submission, row.id) : null;
  const mentionNicks = new Set((await listBlogMentions()).map((person) => person.nick));
  const document = applyBlogMentions(
    sanitizeBlogDocument(working?.body ?? row.body, row.id),
    mentionNicks,
  );
  const counts = (await countsFor([row.id])).get(row.id);
  return {
    id: row.id,
    title: working?.title ?? row.title,
    dek: working?.dek ?? row.dek,
    coverPath: working ? working.coverPath : row.coverPath,
    coverFocus: working?.coverFocus || row.coverFocus,
    categorySlug: working?.categorySlug || row.categorySlug,
    slug: row.slug,
    status: row.status,
    document,
    publishedAt: iso(row.publishedAt),
    updatedAt: row.updatedAt.toISOString(),
    choices: blogCategoryChoices(profile.sports),
    path: publicPath(row.status, row.categorySlug, row.slug),
    confirmed: user.emailVerified || user.phoneVerified,
    pagePublished: profile.status === "published",
    usefulCount: counts?.useful ?? 0,
    likeCount: counts?.like ?? 0,
    commentCount: counts?.comments ?? 0,
    viewCount: counts?.views ?? 0,
    moderationNote: working?.state === "rejected" ? working.note : row.moderationNote,
    tags: working ? working.tags : await listPostTags(row.id, row.categorySlug),
    submission: working?.state ?? "",
  };
}

export type BlogPreview = {
  id: string;
  title: string;
  dek: string;
  coverPath: string;
  coverFocus: string;
  categorySlug: string;
  categoryLabel: string;
  document: BlogDocument;
  mentions: BlogMention[];
  tags: BlogTagChoice[];
  authorFace: BlogAuthorFace;
  trainerSlug: string;
  clubSlug: string;
  publishedAt: string | null;
  note: string;
};

async function trainerPreviewFace(authorUserId: string, profileId: string) {
  const [face] = await getDb()
    .select({
      email: users.email,
      handle: trainerProfiles.instagramHandle,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      trainerSlug: trainerProfiles.slug,
      trainerStatus: trainerProfiles.status,
      bio: trainerProfiles.bio,
      about: trainerProfiles.about,
      avatarPath: trainerProfiles.avatarPath,
      photos: trainerProfiles.photos,
      accountAvatar: users.avatarPath,
    })
    .from(trainerProfiles)
    .innerJoin(users, eq(users.id, authorUserId))
    .where(eq(trainerProfiles.id, profileId))
    .limit(1);
  return face ? { ...face, kind: "trainer" as const } : null;
}

async function clubPreviewFace(authorUserId: string, profileId: string) {
  const [club] = await getDb()
    .select({
      email: users.email,
      name: clubBranches.name,
      slug: catalogProfiles.slug,
      status: catalogProfiles.status,
      about: clubBranches.about,
      logoPath: clubBranches.logoPath,
      accountAvatar: users.avatarPath,
    })
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .innerJoin(users, eq(users.id, authorUserId))
    .where(eq(clubBranches.profileId, profileId))
    .limit(1);
  if (!club) return null;
  return {
    kind: "club" as const,
    email: club.email,
    handle: "",
    firstName: club.name,
    lastName: "",
    trainerSlug: club.slug,
    trainerStatus: club.status,
    bio: club.about,
    about: [] as string[],
    avatarPath: club.logoPath,
    photos: club.logoPath ? [club.logoPath] : [],
    accountAvatar: club.accountAvatar,
  };
}

/** The author's current text, including a working copy, for a private preview. */
export async function getOwnBlogPreview(
  user: SessionUser,
  postId: string,
): Promise<BlogPreview | null> {
  if (!hasAnyRole(user.roles, ["trainer", "club"]) || !UUID.test(postId)) return null;
  const row = await ownRow(user.id, postId);
  if (!row) return null;
  await ensureClubBlogAuthor();
  const working = row.status === "published" ? readBlogSubmission(row.submission, row.id) : null;
  const face = row.trainerProfileId
    ? await trainerPreviewFace(row.authorUserId, row.trainerProfileId)
    : row.clubProfileId
      ? await clubPreviewFace(row.authorUserId, row.clubProfileId)
      : null;
  if (!face) return null;
  const categorySlug = working?.categorySlug || row.categorySlug;
  const categoryLabel = blogSportLabel(categorySlug) || "";
  const tags = working ? working.tags : await listPostTags(row.id, categorySlug);
  const mentionNicks = new Set((await listBlogMentions()).map((person) => person.nick));
  const document = applyBlogMentions(
    sanitizeBlogDocument(working?.body ?? row.body, row.id),
    mentionNicks,
  );
  return {
    id: row.id,
    title: (working?.title ?? row.title).trim() || "Без названия",
    dek: working?.dek ?? row.dek,
    coverPath: working ? working.coverPath : row.coverPath,
    coverFocus: working?.coverFocus || row.coverFocus,
    categorySlug: categoryLabel ? categorySlug : "",
    categoryLabel,
    document,
    mentions: await mentionFaces(documentMentionNicks(document)),
    tags,
    authorFace: articleAuthor(face),
    trainerSlug: face.kind === "trainer" && face.trainerStatus === "published" ? face.trainerSlug : "",
    clubSlug: face.kind === "club" && face.trainerStatus === "published" ? face.trainerSlug : "",
    publishedAt: iso(row.publishedAt),
    note: blogPreviewNote(row.status, working?.state ?? ""),
  };
}

export async function saveOwnBlogPost(
  user: SessionUser,
  input: {
    id: string;
    title: string;
    dek: string;
    coverPath: string;
    coverFocus: string;
    tags: string[];
    section: string;
    editor: unknown;
    intent: "save" | "publish" | "unpublish";
  },
) {
  assertTrainer(user);
  await ensureClubBlogAuthor();
  if (!UUID.test(input.id)) throw new AuthError("Статья не найдена.", "VALIDATION");
  const profile = await authorPage(user.id);
  const row = await ownRow(user.id, input.id);
  if (!row || !profile) throw new AuthError("Статья не найдена.", "VALIDATION");
  const working = row.status === "published" ? readBlogSubmission(row.submission, row.id) : null;
  if (row.status === "pending" || working?.state === "pending") {
    throw new AuthError("Статья уже на модерации.", "FORBIDDEN");
  }
  if (row.status === "hidden" && input.intent === "publish") {
    throw new AuthError(
      "Статью скрыл сотрудник. Её нельзя опубликовать снова, пока он не вернёт её.",
      "FORBIDDEN",
    );
  }
  const title = sanitizeBlogTitle(input.title);
  const dek = sanitizeBlogDek(input.dek);
  const document = tiptapToBlogDocument(input.editor, row.id);
  const tags = await resolveBlogTags(input.tags, user.id, row.id);
  const categorySlug = blogSectionSlug(input.section);
  const coverPath =
    input.coverPath && isOwnBlogImage(input.coverPath, row.id) ? input.coverPath : "";
  const point = readCoverFocus(input.coverFocus);
  const coverFocus = coverPath ? coverFocusValue(point.x, point.y) : "50 50";
  if (publishedEditKeepsLive(row.status, input.intent)) {
    let nextSlug = working?.slug || row.slug;
    if (input.intent === "publish") {
      const reason = publishBlockReason({
        isTrainer: true,
        confirmed: user.emailVerified || user.phoneVerified,
        pagePublished: profile.status === "published",
        title,
        document,
      });
      if (reason) throw new AuthError(reason, "VALIDATION");
      const preferred =
        (working?.slug && working.categorySlug === categorySlug ? working.slug : "") ||
        (row.slug && row.categorySlug === categorySlug ? row.slug : "") ||
        blogSlugFromTitle(title) ||
        "post";
      nextSlug = await freeSlug(categorySlug, preferred, row.id);
    }
    const next: BlogWorkingCopy = {
      state: input.intent === "publish" ? "pending" : "editing",
      note: input.intent === "publish" ? "" : working?.state === "rejected" ? working.note : "",
      title,
      dek,
      coverPath,
      coverFocus,
      categorySlug,
      slug: nextSlug,
      body: document,
      tags,
    };
    const held = await getDb()
      .update(blogPosts)
      .set({ submission: next, updatedAt: new Date() })
      .where(and(
        eq(blogPosts.id, row.id),
        eq(blogPosts.status, "published"),
        working
          ? sql`${blogPosts.submission}->>'state' = ${working.state}`
          : isNull(blogPosts.submission),
      ))
      .returning({ id: blogPosts.id });
    if (held.length === 0) throw new AuthError("Статья уже на модерации.", "FORBIDDEN");
    return {
      status: "published" as const,
      held: true,
      title,
      slug: row.slug,
      path: publicPath("published", row.categorySlug, row.slug),
      document,
      tags,
      submission: next.state,
    };
  }
  let status: BlogStatus = row.status;
  let slug = row.slug;
  const publishedAt = row.publishedAt;
  let moderationNote = row.moderationNote;
  if (input.intent === "unpublish") {
    if (status === "published" || status === "rejected") status = "draft";
  }
  if (input.intent === "publish") {
    const reason = publishBlockReason({
      isTrainer: true,
      confirmed: user.emailVerified || user.phoneVerified,
      pagePublished: profile.status === "published",
      title,
      document,
    });
    if (reason) throw new AuthError(reason, "VALIDATION");
    const preferred =
      slug && row.categorySlug === categorySlug ? slug : blogSlugFromTitle(title) || "post";
    slug = await freeSlug(categorySlug, preferred, row.id);
    status = "pending";
    moderationNote = "";
  }
  const nextCategory = categorySlug;
  if (status !== "draft" && slug && nextCategory !== row.categorySlug) {
    slug = await freeSlug(nextCategory, slug, row.id);
  }
  const written = await getDb()
    .update(blogPosts)
    .set({
      title,
      dek,
      coverPath,
      coverFocus,
      categorySlug: nextCategory,
      slug,
      body: document,
      status,
      publishedAt,
      moderationNote,
      submission: null,
      updatedAt: new Date(),
    })
    .where(and(eq(blogPosts.id, row.id), eq(blogPosts.status, row.status)))
    .returning({ id: blogPosts.id });
  if (written.length === 0) throw new AuthError("Статья уже на модерации.", "FORBIDDEN");
  await replacePostTags(row.id, tags);
  if (status === "published" || status === "hidden") {
    await captureBlogRevision(row.id, user.id, "author");
  }
  if (row.coverPath && row.coverPath !== coverPath) {
    const file = mediaFile(row.id, row.coverPath);
    if (file) await removeImageSet(file);
  }
  return {
    status,
    held: false,
    title,
    slug,
    path: publicPath(status, nextCategory, slug),
    document,
    tags,
    submission: "" as const,
  };
}

export async function deleteOwnBlogDraft(user: SessionUser, postId: string) {
  assertTrainer(user);
  if (!UUID.test(postId)) throw new AuthError("Статья не найдена.", "VALIDATION");
  const row = await ownRow(user.id, postId);
  if (!row) throw new AuthError("Статья не найдена.", "VALIDATION");
  if (row.status !== "draft")
    throw new AuthError("Сначала снимите статью с публикации.", "VALIDATION");
  await getDb().delete(blogPosts).where(eq(blogPosts.id, row.id));
  await rm(path.join(process.cwd(), "public", "media", "blog", row.id), {
    recursive: true,
    force: true,
  });
}

export async function storeBlogImage(user: SessionUser, postId: string, image: string) {
  assertTrainer(user);
  if (!UUID.test(postId)) throw new AuthError("Статья не найдена.", "VALIDATION");
  const row = await ownRow(user.id, postId);
  if (!row) throw new AuthError("Статья не найдена.", "VALIDATION");
  const working = row.status === "published" ? readBlogSubmission(row.submission, row.id) : null;
  if (row.status === "pending" || working?.state === "pending") {
    throw new AuthError("Статья уже на модерации.", "FORBIDDEN");
  }
  const document = sanitizeBlogDocument(working?.body ?? row.body, row.id);
  const coverPath = working ? working.coverPath : row.coverPath;
  const used =
    (coverPath ? 1 : 0) +
    document.blocks.reduce((sum, block) => {
      if (block.type === "image") return sum + 1;
      if (block.type === "gallery") return sum + block.images.length;
      return sum;
    }, 0);
  if (used >= 30) throw new AuthError("В одной статье не больше 30 фото.", "VALIDATION");
  const parsed = readBlogImage(image);
  if (!parsed.ok) {
    throw new AuthError(
      parsed.reason === "size" ? "Фото больше 2 МБ." : "Нужен файл изображения.",
      "VALIDATION",
    );
  }
  const buffer = Buffer.from(parsed.bytes);
  const name = randomBytes(6).toString("hex");
  const stored = blogImagePath(postId, name);
  try {
    await writeImageSet(buffer, path.join(process.cwd(), "public", stored), "attention", "later");
  } catch {
    throw new AuthError("Этот файл не открывается как фото.", "VALIDATION");
  }
  return { path: stored };
}

export async function listPublicBlogTiles(tag = ""): Promise<BlogTile[]> {
  await ensureClubBlogAuthor();
  const theme = tag.trim().toLowerCase();
  const db = getDb();
  const themed = /^[a-z0-9-]{1,60}$/.test(theme)
    ? exists(
        db
          .select({ postId: blogPostTags.postId })
          .from(blogPostTags)
          .innerJoin(blogTags, eq(blogTags.id, blogPostTags.tagId))
          .where(
            and(
              eq(blogPostTags.postId, blogPosts.id),
              eq(blogTags.slug, theme),
            ),
          ),
      )
    : undefined;
  const rows = await db
    .select(postSelect)
    .from(blogPosts)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, blogPosts.trainerProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, blogPosts.clubProfileId))
    .leftJoin(clubAuthor, eq(clubAuthor.id, blogPosts.clubProfileId))
    .innerJoin(users, eq(users.id, blogPosts.authorUserId))
    .where(
      themed ? and(eq(blogPosts.status, "published"), themed) : eq(blogPosts.status, "published"),
    )
    .orderBy(desc(blogPosts.publishedAt))
    .limit(60);
  return tilesFrom(rows);
}

/** Newest published articles for the homepage and article ribbons. Local fixture ids stay on /blog. */
export async function listHomeBlogTiles(exceptId = ""): Promise<BlogTile[]> {
  await ensureClubBlogAuthor();
  const skip = /^[0-9a-f-]{36}$/i.test(exceptId) ? ne(blogPosts.id, exceptId) : undefined;
  const rows = await getDb()
    .select(postSelect)
    .from(blogPosts)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, blogPosts.trainerProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, blogPosts.clubProfileId))
    .leftJoin(clubAuthor, eq(clubAuthor.id, blogPosts.clubProfileId))
    .innerJoin(users, eq(users.id, blogPosts.authorUserId))
    .where(and(eq(blogPosts.status, "published"), sql`${blogPosts.id}::text not like 'c0ffee00-%'`, skip))
    .orderBy(sql`${blogPosts.publishedAt} desc nulls last`)
    .limit(5);
  return tilesFrom(rows);
}

function themeCounts(
  rows: { slug: string; label: string; total: number }[],
  total: number,
): { themes: BlogThemeCount[]; total: number } {
  return {
    themes: rows.map((row) => ({
      slug: row.slug,
      label: presentTagLabel(row.label),
      count: Number(row.total) || 0,
    })),
    total: Number(total) || 0,
  };
}

/** Tags published posts carry, including a sport or a section. The unused dictionary stays out. */
export async function listBlogThemes(): Promise<{ themes: BlogThemeCount[]; total: number }> {
  const db = getDb();
  const [rows, [all]] = await Promise.all([
    db
      .select({
        slug: blogTags.slug,
        label: blogTags.label,
        total: sql<number>`count(distinct ${blogPosts.id})`,
      })
      .from(blogTags)
      .innerJoin(blogPostTags, eq(blogPostTags.tagId, blogTags.id))
      .innerJoin(blogPosts, eq(blogPosts.id, blogPostTags.postId))
      .where(eq(blogPosts.status, "published"))
      .groupBy(blogTags.slug, blogTags.label)
      .orderBy(desc(sql`count(distinct ${blogPosts.id})`), asc(blogTags.label)),
    db.select({ total: count() }).from(blogPosts).where(eq(blogPosts.status, "published")),
  ]);
  return themeCounts(rows, all?.total ?? 0);
}

/** Theme tags on this author's published posts. Counts are that author's posts. */
export async function listAuthorBlogThemes(
  userId: string,
): Promise<{ themes: BlogThemeCount[]; total: number }> {
  const db = getDb();
  const own = and(eq(blogPosts.authorUserId, userId), eq(blogPosts.status, "published"));
  const [rows, [all]] = await Promise.all([
    db
      .select({
        slug: blogTags.slug,
        label: blogTags.label,
        total: sql<number>`count(distinct ${blogPosts.id})`,
      })
      .from(blogTags)
      .innerJoin(blogPostTags, eq(blogPostTags.tagId, blogTags.id))
      .innerJoin(blogPosts, eq(blogPosts.id, blogPostTags.postId))
      .where(own)
      .groupBy(blogTags.slug, blogTags.label)
      .orderBy(desc(sql`count(distinct ${blogPosts.id})`), asc(blogTags.label)),
    db.select({ total: count() }).from(blogPosts).where(own),
  ]);
  return themeCounts(rows, all?.total ?? 0);
}

export type TrainerPublicBlog = {
  nick: string;
  posts: Array<{
    id: string;
    title: string;
    coverPath: string;
    coverFocus: string;
    categorySlug: string;
    slug: string;
    publishedAt: string | null;
    viewCount: number;
    commentCount: number;
    likeCount: number;
  }>;
};

/** Published articles of the trainer who owns this public slug. Empty when there is no blog. */
export async function getTrainerPublicBlog(slug: string): Promise<TrainerPublicBlog | null> {
  const key = slug.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{0,59}$/.test(key)) return null;
  const author = (await loadAuthors()).find(
    (item) => item.trainerSlug === key || item.nick === key || item.aliases.includes(key),
  );
  if (!author) return null;
  const rows = await getDb()
    .select({
      id: blogPosts.id,
      title: blogPosts.title,
      coverPath: blogPosts.coverPath,
      coverFocus: blogPosts.coverFocus,
      categorySlug: blogPosts.categorySlug,
      slug: blogPosts.slug,
      publishedAt: blogPosts.publishedAt,
    })
    .from(blogPosts)
    .where(and(eq(blogPosts.authorUserId, author.userId), eq(blogPosts.status, "published")))
    .orderBy(desc(blogPosts.publishedAt));
  if (rows.length === 0) return null;
  const counts = await countsFor(rows.map((row) => row.id));
  return {
    nick: author.nick,
    posts: rows.map((row) => {
      const count = counts.get(row.id);
      return {
        id: row.id,
        title: row.title || "Без названия",
        coverPath: row.coverPath,
        coverFocus: row.coverFocus || "50 50",
        categorySlug: row.categorySlug,
        slug: row.slug,
        publishedAt: iso(row.publishedAt),
        viewCount: count?.views ?? 0,
        commentCount: count?.comments ?? 0,
        likeCount: (count?.like ?? 0) + (count?.useful ?? 0),
      };
    }),
  };
}

/** Published articles written by this club. Empty when the club has no blog yet. */
export async function getClubPublicBlog(slug: string): Promise<TrainerPublicBlog | null> {
  const key = slug.trim().toLowerCase();
  if (!CLUB_PATH_SLUG.test(key)) return null;
  await ensureClubBlogAuthor();
  const [club] = await getDb()
    .select({
      id: catalogProfiles.id,
      name: clubBranches.name,
      email: users.email,
      status: catalogProfiles.status,
    })
    .from(catalogProfiles)
    .innerJoin(clubBranches, eq(clubBranches.profileId, catalogProfiles.id))
    .innerJoin(clubMemberships, and(
      eq(clubMemberships.profileId, catalogProfiles.id),
      eq(clubMemberships.status, "active"),
      eq(clubMemberships.role, "owner"),
    ))
    .innerJoin(users, eq(users.id, clubMemberships.userId))
    .where(and(eq(catalogProfiles.slug, key), eq(catalogProfiles.kind, "club_branch")))
    .limit(1);
  if (!club || club.status !== "published") return null;
  const rows = await getDb()
    .select({
      id: blogPosts.id,
      title: blogPosts.title,
      coverPath: blogPosts.coverPath,
      coverFocus: blogPosts.coverFocus,
      categorySlug: blogPosts.categorySlug,
      slug: blogPosts.slug,
      publishedAt: blogPosts.publishedAt,
    })
    .from(blogPosts)
    .where(and(eq(blogPosts.clubProfileId, club.id), eq(blogPosts.status, "published")))
    .orderBy(desc(blogPosts.publishedAt));
  if (rows.length === 0) return null;
  const nick = blogAuthorKey({ email: club.email, personName: club.name, trainerSlug: key }).nick;
  if (!nick) return null;
  const counts = await countsFor(rows.map((row) => row.id));
  return {
    nick,
    posts: rows.map((row) => {
      const count = counts.get(row.id);
      return {
        id: row.id,
        title: row.title || "Без названия",
        coverPath: row.coverPath,
        coverFocus: row.coverFocus || "50 50",
        categorySlug: row.categorySlug,
        slug: row.slug,
        publishedAt: iso(row.publishedAt),
        viewCount: count?.views ?? 0,
        commentCount: count?.comments ?? 0,
        likeCount: (count?.like ?? 0) + (count?.useful ?? 0),
      };
    }),
  };
}

export async function listCategoryBlogTiles(category: string): Promise<BlogTile[] | null> {
  await ensureClubBlogAuthor();
  const slug = category.trim().toLowerCase();
  if (!CATEGORY.test(slug) || !blogSportLabel(slug)) return null;
  const rows = await getDb()
    .select(postSelect)
    .from(blogPosts)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, blogPosts.trainerProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, blogPosts.clubProfileId))
    .leftJoin(clubAuthor, eq(clubAuthor.id, blogPosts.clubProfileId))
    .innerJoin(users, eq(users.id, blogPosts.authorUserId))
    .where(and(eq(blogPosts.status, "published"), eq(blogPosts.categorySlug, slug)))
    .orderBy(desc(blogPosts.publishedAt))
    .limit(60);
  return tilesFrom(rows);
}

export async function getPublicBlogArticle(
  category: string,
  slug: string,
  viewer: SessionUser | null,
  review = false,
): Promise<BlogArticle | null> {
  await ensureClubBlogAuthor();
  const categorySlug = category.trim().toLowerCase();
  const postSlug = slug.trim().toLowerCase();
  const root = categorySlug === "";
  if (root) {
    if (!/^[a-z0-9-]{1,60}$/.test(postSlug) || blogRootReserved(postSlug)) return null;
  } else if (
    !CATEGORY.test(categorySlug) ||
    !/^[a-z0-9-]{1,60}$/.test(postSlug) ||
    !blogSportLabel(categorySlug)
  ) {
    return null;
  }
  const [row] = await getDb()
    .select({
      ...postSelect,
      body: blogPosts.body,
      submission: blogPosts.submission,
      bio: sql<string>`coalesce(${trainerProfiles.bio}, ${clubBranches.about}, '')`,
      about: trainerProfiles.about,
      avatarPath: trainerProfiles.avatarPath,
      photos: trainerProfiles.photos,
      accountAvatar: users.avatarPath,
      verified: trainerProfiles.verified,
      emailVerifiedAt: users.emailVerifiedAt,
      phoneVerifiedAt: users.phoneVerifiedAt,
    })
    .from(blogPosts)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, blogPosts.trainerProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, blogPosts.clubProfileId))
    .leftJoin(clubAuthor, eq(clubAuthor.id, blogPosts.clubProfileId))
    .innerJoin(users, eq(users.id, blogPosts.authorUserId))
    .where(
      and(
        eq(blogPosts.categorySlug, categorySlug),
        eq(blogPosts.slug, postSlug),
        ne(blogPosts.status, "draft"),
      ),
    )
    .limit(1);
  if (!row) return null;
  const staff = Boolean(viewer && isStaff(viewer.roles));
  if (row.status !== "published" && !staff) return null;
  const pendingCopy =
    staff && review && row.status === "published"
      ? readBlogSubmission(row.submission, row.id)
      : null;
  const preview = pendingCopy?.state === "pending" ? pendingCopy : null;
  const [tile] = await tilesFrom([row]);
  const comments = await getDb()
    .select({
      id: blogComments.id,
      authorName: blogComments.authorName,
      body: blogComments.body,
      createdAt: blogComments.createdAt,
      userId: blogComments.userId,
      parentId: blogComments.parentId,
      status: blogComments.status,
      imageExt: blogComments.imageExt,
    })
    .from(blogComments)
    .where(
      and(
        eq(blogComments.postId, row.id),
        inArray(blogComments.status, ["published", "removed"]),
      ),
    )
    .orderBy(asc(blogComments.createdAt))
    .limit(200);
  const faces = await commentFaces(comments.map((comment) => comment.userId));
  const votes = await commentVotes(
    comments.map((comment) => comment.id),
    viewer?.id ?? null,
  );
  const mine = viewer
    ? await getDb()
        .select({ kind: blogVotes.kind })
        .from(blogVotes)
        .where(and(eq(blogVotes.postId, row.id), eq(blogVotes.userId, viewer.id)))
        .limit(1)
    : [];
  const shownTitle = preview?.title || tile.title;
  const mentionNicks = new Set((await listBlogMentions()).map((person) => person.nick));
  const document = applyBlogMentions(
    sanitizeBlogDocument(preview?.body ?? row.body, row.id),
    mentionNicks,
  );
  const commentBodies = comments.flatMap((comment) =>
    comment.status === "removed" ? [] : blogMentionNicksIn(comment.body),
  );
  return {
    ...tile,
    title: shownTitle,
    lead: preview ? leadOf(shownTitle, preview.dek, preview.body) : tile.lead,
    coverPath: preview ? preview.coverPath : tile.coverPath,
    coverFocus: preview?.coverFocus || tile.coverFocus,
    dek: preview?.dek ?? row.dek,
    reviewing: Boolean(preview),
    document,
    mentions: await mentionFaces([...documentMentionNicks(document), ...commentBodies]),
    comments: comments.map((comment) => {
      const face = faces.get(comment.userId);
      return {
        id: comment.id,
        authorNick: comment.authorName,
        avatarPath: face?.avatarPath ?? "",
        authorSlug: face?.authorSlug ?? "",
        body: comment.status === "removed" ? "" : comment.body,
        image: comment.status === "published" && Boolean(comment.imageExt),
        createdAt: comment.createdAt.toISOString(),
        mine: comment.status === "removed" ? false : viewer?.id === comment.userId,
        removed: comment.status === "removed",
        parentId: comment.parentId,
        upCount: votes.counts.get(comment.id)?.up ?? 0,
        downCount: votes.counts.get(comment.id)?.down ?? 0,
        viewerVote: votes.mine.get(comment.id) ?? null,
      };
    }),
    authorFace: articleAuthor({
      email: row.email,
      handle: row.handle,
      firstName: row.firstName,
      lastName: row.lastName,
      trainerSlug: row.trainerSlug || row.clubSlug,
      bio: row.bio,
      about: row.about ?? [],
      avatarPath: row.avatarPath ?? "",
      photos: row.photos ?? [],
      accountAvatar: row.accountAvatar,
    }),
    viewerUseful: false,
    viewerLike: mine.length > 0,
    viewerStaff: staff,
    viewerOwner: viewer?.id === row.authorUserId,
    signedIn: Boolean(viewer),
    tags: preview ? preview.tags : await listPostTags(row.id, row.categorySlug),
    authorTrusted: row.clubSlug
      ? row.emailVerifiedAt != null || row.phoneVerifiedAt != null
      : trainerAccountReady({
          verified: row.verified === true,
          emailVerifiedAt: row.emailVerifiedAt,
          phoneVerifiedAt: row.phoneVerifiedAt,
        }),
  };
}

export async function toggleBlogVote(userId: string, postId: string) {
  if (!UUID.test(postId) || !UUID.test(userId))
    throw new AuthError("Статья не найдена.", "VALIDATION");
  const [post] = await getDb()
    .select({ id: blogPosts.id, status: blogPosts.status })
    .from(blogPosts)
    .where(and(eq(blogPosts.id, postId), eq(blogPosts.status, "published")))
    .limit(1);
  if (!post) throw new AuthError("Статья не найдена.", "VALIDATION");
  const db = getDb();
  const existing = await db
    .select({ id: blogVotes.id })
    .from(blogVotes)
    .where(and(eq(blogVotes.postId, postId), eq(blogVotes.userId, userId)));
  if (existing.length > 0) {
    await db
      .delete(blogVotes)
      .where(and(eq(blogVotes.postId, postId), eq(blogVotes.userId, userId)));
    return { on: false };
  }
  await db.insert(blogVotes).values({
    id: randomUUID(),
    postId,
    userId,
    visitorId: null,
    kind: "useful",
  });
  return { on: true };
}

async function commentVotes(commentIds: string[], viewerId: string | null) {
  const counts = new Map<string, { up: number; down: number }>();
  const mine = new Map<string, "up" | "down">();
  const ids = commentIds.filter((id) => UUID.test(id));
  if (ids.length === 0) return { counts, mine };
  try {
    const rows = await getDb()
      .select({
        commentId: blogCommentVotes.commentId,
        direction: blogCommentVotes.direction,
        total: count(),
      })
      .from(blogCommentVotes)
      .where(inArray(blogCommentVotes.commentId, ids))
      .groupBy(blogCommentVotes.commentId, blogCommentVotes.direction);
    for (const row of rows) {
      const item = counts.get(row.commentId) ?? { up: 0, down: 0 };
      item[row.direction] = Number(row.total) || 0;
      counts.set(row.commentId, item);
    }
    if (viewerId && UUID.test(viewerId)) {
      const own = await getDb()
        .select({
          commentId: blogCommentVotes.commentId,
          direction: blogCommentVotes.direction,
        })
        .from(blogCommentVotes)
        .where(
          and(inArray(blogCommentVotes.commentId, ids), eq(blogCommentVotes.userId, viewerId)),
        );
      for (const row of own) mine.set(row.commentId, row.direction);
    }
  } catch (error) {
    if (!missingTable(error)) throw error;
  }
  return { counts, mine };
}

export async function toggleBlogCommentVote(
  userId: string,
  commentId: string,
  direction: "up" | "down",
) {
  if (!UUID.test(commentId) || !UUID.test(userId)) {
    throw new AuthError("Комментарий не найден.", "VALIDATION");
  }
  const db = getDb();
  await db.transaction(async (tx) => {
    const [comment] = await tx
      .select({ id: blogComments.id, status: blogComments.status })
      .from(blogComments)
      .where(eq(blogComments.id, commentId))
      .limit(1);
    if (!comment || comment.status !== "published") {
      throw new AuthError("Комментарий не найден.", "VALIDATION");
    }
    const [existing] = await tx
      .select({ id: blogCommentVotes.id, direction: blogCommentVotes.direction })
      .from(blogCommentVotes)
      .where(and(eq(blogCommentVotes.commentId, commentId), eq(blogCommentVotes.userId, userId)))
      .limit(1);
    if (!existing) {
      await tx.insert(blogCommentVotes).values({ id: randomUUID(), commentId, userId, direction });
      return;
    }
    if (existing.direction === direction) {
      await tx.delete(blogCommentVotes).where(eq(blogCommentVotes.id, existing.id));
      return;
    }
    await tx
      .update(blogCommentVotes)
      .set({ direction })
      .where(eq(blogCommentVotes.id, existing.id));
  });
  const loaded = await commentVotes([commentId], userId);
  const tally = loaded.counts.get(commentId) ?? { up: 0, down: 0 };
  return { direction: loaded.mine.get(commentId) ?? null, up: tally.up, down: tally.down };
}

const BLOG_COMMENT_DEPTH = 5;

export async function addBlogComment(
  user: SessionUser,
  postId: string,
  raw: string,
  parentId = "",
  image?: { fileName: string; dataUrl: string },
) {
  if (!UUID.test(postId)) throw new AuthError("Статья не найдена.", "VALIDATION");
  if (typeof raw !== "string" || raw.length > BLOG_COMMENT_INPUT_CAP) {
    throw new AuthError("Комментарий длиннее 2000 символов.", "VALIDATION");
  }
  const body = sanitizeBlogComment(raw);
  if (!body && raw.trim() && blogTextLength(raw) > 0) {
    throw new AuthError("Комментарий длиннее 2000 символов.", "VALIDATION");
  }
  const db = getDb();
  const [post] = await db
    .select({ id: blogPosts.id })
    .from(blogPosts)
    .where(and(eq(blogPosts.id, postId), eq(blogPosts.status, "published")))
    .limit(1);
  if (!post) throw new AuthError("Статья не найдена.", "VALIDATION");
  let replyTo: string | null = null;
  if (parentId) {
    if (!UUID.test(parentId)) throw new AuthError("Комментарий не найден.", "VALIDATION");
    const [parent] = await db
      .select({
        id: blogComments.id,
        parentId: blogComments.parentId,
        status: blogComments.status,
      })
      .from(blogComments)
      .where(and(eq(blogComments.id, parentId), eq(blogComments.postId, postId)))
      .limit(1);
    if (!parent || parent.status !== "published")
      throw new AuthError("Комментарий не найден.", "VALIDATION");
    let depth = 1;
    let nextId = parent.parentId;
    const seen = new Set<string>([parent.id]);
    while (nextId) {
      if (seen.has(nextId) || depth >= BLOG_COMMENT_DEPTH)
        throw new AuthError("Дальше пяти уровней ответить нельзя.", "VALIDATION");
      seen.add(nextId);
      depth += 1;
      const [ancestor] = await db
        .select({ parentId: blogComments.parentId })
        .from(blogComments)
        .where(and(eq(blogComments.id, nextId), eq(blogComments.postId, postId)))
        .limit(1);
      nextId = ancestor?.parentId ?? null;
    }
    if (depth >= BLOG_COMMENT_DEPTH)
      throw new AuthError("Дальше пяти уровней ответить нельзя.", "VALIDATION");
    replyTo = parent.id;
  }
  if (!body && !image) throw new AuthError("Напишите комментарий или прикрепите фото.", "VALIDATION");
  const id = randomUUID();
  let imageExt: string | null = null;
  if (image) {
    const decoded = decodeAttachmentDataUrl(image.dataUrl);
    if (!decoded) throw new AuthError(ATTACHMENT_UNREADABLE, "VALIDATION");
    const sniffed = sniffCommentImage(decoded.bytes, image.fileName, decoded.mime);
    if (!sniffed.ok) throw new AuthError(sniffed.message, "VALIDATION");
    if (!(await imageDecodes(decoded.bytes))) throw new AuthError(BLOG_COMMENT_IMAGE_TYPE, "VALIDATION");
    imageExt = sniffed.file.ext;
    try {
      await writeCommentImage(id, imageExt, decoded.bytes);
    } catch (error) {
      await removeCommentImage(id, imageExt);
      logCaught("form", "form.blog.comment.image", error, { actorUserId: user.id, target: postId });
      throw new AuthError("Не удалось сохранить фото.", "VALIDATION");
    }
  }
  const authorName = blogAuthorLabel(user.email, joinTrainerName(user.firstName, user.lastName));
  try {
    await db.insert(blogComments).values({
      id,
      postId,
      userId: user.id,
      authorName,
      body,
      parentId: replyTo,
      imageExt,
    });
    await syncCommentNotice(id);
  } catch (error) {
    if (imageExt) await removeCommentImage(id, imageExt);
    throw error;
  }
  const face = (await commentFaces([user.id])).get(user.id);
  return {
    id,
    authorNick: authorName,
    avatarPath: face?.avatarPath || user.avatarPath,
    authorSlug: face?.authorSlug ?? "",
    body,
    image: Boolean(imageExt),
    createdAt: new Date().toISOString(),
    parentId: replyTo,
    removed: false,
    upCount: 0,
    downCount: 0,
    viewerVote: null,
  };
}

async function commentFaces(userIds: string[]) {
  const ids = [...new Set(userIds.filter((id) => UUID.test(id)))];
  const faces = new Map<string, { avatarPath: string; authorSlug: string }>();
  if (ids.length === 0) return faces;
  const db = getDb();
  const [people, profiles] = await Promise.all([
    db
      .select({ id: users.id, avatarPath: users.avatarPath })
      .from(users)
      .where(inArray(users.id, ids)),
    db
      .select({
        ownerUserId: trainerProfiles.ownerUserId,
        slug: trainerProfiles.slug,
        status: trainerProfiles.status,
        updatedAt: trainerProfiles.updatedAt,
      })
      .from(trainerProfiles)
      .where(
        and(inArray(trainerProfiles.ownerUserId, ids), eq(trainerProfiles.status, "published")),
      ),
  ]);
  for (const person of people) {
    faces.set(person.id, {
      avatarPath: person.avatarPath,
      authorSlug: publishedAuthorSlug(profiles, person.id, "") ?? "",
    });
  }
  return faces;
}

function isUniqueViolation(error: unknown) {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if ((current as { code?: string }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

export async function reportBlogComment(
  user: SessionUser,
  commentId: string,
  reasonId: string,
  rawNote: string,
) {
  if (!UUID.test(commentId)) throw new AuthError("Комментарий не найден.", "VALIDATION");
  const reason = REPORT_REASONS.find((item) => item.id === reasonId);
  if (!reason) throw new AuthError("Укажите причину.", "VALIDATION");
  const note = reviewPlainText(rawNote);
  if (!note) throw new AuthError("Напишите комментарий.", "VALIDATION");
  if (reviewTextLength(note) > REPORT_COMMENT_MAX_LENGTH) {
    throw new AuthError("Комментарий — не длиннее 1000 символов.", "VALIDATION");
  }
  const db = getDb();
  const [comment] = await db
    .select({
      id: blogComments.id,
      userId: blogComments.userId,
      status: blogComments.status,
      postStatus: blogPosts.status,
      trainerName: trainerProfiles.fullName,
      trainerFirst: trainerProfiles.firstName,
      trainerLast: trainerProfiles.lastName,
    })
    .from(blogComments)
    .innerJoin(blogPosts, eq(blogPosts.id, blogComments.postId))
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, blogPosts.trainerProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, blogPosts.clubProfileId))
    .leftJoin(clubAuthor, eq(clubAuthor.id, blogPosts.clubProfileId))
    .where(eq(blogComments.id, commentId))
    .limit(1);
  if (!comment || comment.status !== "published" || comment.postStatus !== "published") {
    throw new AuthError("Комментарий не найден.", "VALIDATION");
  }
  if (comment.userId === user.id) {
    throw new AuthError("На свой комментарий пожаловаться нельзя.", "VALIDATION");
  }
  try {
    await db.insert(blogCommentReports).values({
      commentId,
      reporterId: user.id,
      reason: reason.label,
      comment: note,
      status: "new",
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return { ok: true as const, duplicate: true };
  }
  const trainerName =
    (comment.trainerName ?? "").trim() ||
    [comment.trainerFirst, comment.trainerLast].filter(Boolean).join(" ") ||
    "Тренер";
  try {
    await notifyStaffAboutReport({
      conversationId: commentId,
      reporterName: blogAuthorLabel(user.email, joinTrainerName(user.firstName, user.lastName)),
      reporterAvatar: user.avatarPath,
      reporterSide: "client",
      trainerName,
      reason: reason.label,
      comment: note,
      kind: "comment",
    });
  } catch (error) {
    logCaught("form", "form.blog.comment.report", error, {
      actorUserId: user.id,
      target: commentId,
    });
  }
  return { ok: true as const, duplicate: false };
}

export async function hideReportedBlogComment(user: SessionUser, reportId: string) {
  assertStaff(user.roles);
  if (!UUID.test(reportId)) throw new AuthError("Жалоба не найдена.", "VALIDATION");
  const db = getDb();
  const [report] = await db
    .select({ commentId: blogCommentReports.commentId })
    .from(blogCommentReports)
    .where(eq(blogCommentReports.id, reportId))
    .limit(1);
  if (!report) throw new AuthError("Жалоба не найдена.", "VALIDATION");
  await db
    .update(blogComments)
    .set({ status: "hidden" })
    .where(eq(blogComments.id, report.commentId));
  await db
    .update(blogCommentReports)
    .set({ status: "reviewed" })
    .where(
      and(eq(blogCommentReports.commentId, report.commentId), eq(blogCommentReports.status, "new")),
    );
  await syncCommentNotice(report.commentId);
  return { commentId: report.commentId };
}

const VISIBLE_COMMENT = ["published", "removed"] as const;

async function visibleReplies(postId: string, parentId: string) {
  return getDb()
    .select({ id: blogComments.id })
    .from(blogComments)
    .where(
      and(
        eq(blogComments.postId, postId),
        eq(blogComments.parentId, parentId),
        inArray(blogComments.status, [...VISIBLE_COMMENT]),
      ),
    );
}

export async function deleteOwnBlogComment(user: SessionUser, commentId: string) {
  if (!UUID.test(commentId)) throw new AuthError("Комментарий не найден.", "VALIDATION");
  const db = getDb();
  const [row] = await db
    .select()
    .from(blogComments)
    .where(eq(blogComments.id, commentId))
    .limit(1);
  if (!row || row.userId !== user.id || row.status !== "published") {
    throw new AuthError("Комментарий не найден.", "VALIDATION");
  }
  const replies = await visibleReplies(row.postId, row.id);
  if (replies.length > 0) {
    if (row.imageExt) await removeCommentImage(row.id, row.imageExt);
    await db
      .update(blogComments)
      .set({ status: "removed", body: "", imageExt: null })
      .where(eq(blogComments.id, row.id));
    await syncCommentNotice(row.id);
    return { postId: row.postId, keptId: row.id, removedIds: [] as string[] };
  }
  const removedIds = [row.id];
  let parentId = row.parentId;
  if (row.imageExt) await removeCommentImage(row.id, row.imageExt);
  await db.delete(blogComments).where(eq(blogComments.id, row.id));
  while (parentId) {
    const [parent] = await db
      .select({
        id: blogComments.id,
        parentId: blogComments.parentId,
        status: blogComments.status,
        imageExt: blogComments.imageExt,
      })
      .from(blogComments)
      .where(and(eq(blogComments.id, parentId), eq(blogComments.postId, row.postId)))
      .limit(1);
    if (!parent || parent.status !== "removed") break;
    const left = await visibleReplies(row.postId, parent.id);
    if (left.length > 0) break;
    removedIds.push(parent.id);
    parentId = parent.parentId;
    if (parent.imageExt) await removeCommentImage(parent.id, parent.imageExt);
    await db.delete(blogComments).where(eq(blogComments.id, parent.id));
  }
  for (const id of removedIds) await syncCommentNotice(id);
  return { postId: row.postId, keptId: null as string | null, removedIds };
}

export async function setBlogPostHidden(user: SessionUser, postId: string, hidden: boolean) {
  assertStaff(user.roles);
  if (!UUID.test(postId)) throw new AuthError("Статья не найдена.", "VALIDATION");
  const [row] = await getDb()
    .select({
      id: blogPosts.id,
      status: blogPosts.status,
      trainerSlug: trainerProfiles.slug,
      pageStatus: trainerProfiles.status,
    })
    .from(blogPosts)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, blogPosts.trainerProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, blogPosts.clubProfileId))
    .leftJoin(clubAuthor, eq(clubAuthor.id, blogPosts.clubProfileId))
    .where(eq(blogPosts.id, postId))
    .limit(1);
  if (!row || row.status === "draft") throw new AuthError("Статья не найдена.", "VALIDATION");
  const status: BlogStatus = hidden
    ? "hidden"
    : row.pageStatus === "published"
      ? "published"
      : "draft";
  await getDb()
    .update(blogPosts)
    .set({ status, submission: null, updatedAt: new Date() })
    .where(eq(blogPosts.id, row.id));
  await captureBlogRevision(row.id, user.id, "staff");
  await syncPublishedPostMentions(row.id);
  return { status, trainerSlug: row.trainerSlug };
}

type AuthorRow = {
  nick: string;
  label: string;
  mention: boolean;
  mentionNick: string;
  aliases: string[];
  trainerSlug: string;
  clubSlug: string;
  clubPhoto: string;
  clubAbout: string;
  userId: string;
};

let authorCache: { at: number; rows: AuthorRow[] } | null = null;

async function loadAuthors(): Promise<AuthorRow[]> {
  if (authorCache && Date.now() - authorCache.at < 60_000) return authorCache.rows;
  await ensureClubBlogAuthor();
  const rows = await getDb()
    .select({
      userId: users.id,
      email: users.email,
      handle: trainerProfiles.instagramHandle,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      slug: trainerProfiles.slug,
      status: trainerProfiles.status,
    })
    .from(trainerProfiles)
    .innerJoin(users, eq(users.id, trainerProfiles.ownerUserId))
    .where(
      or(
        eq(trainerProfiles.status, "published"),
        exists(
          getDb()
            .select({ id: blogPosts.id })
            .from(blogPosts)
            .where(and(eq(blogPosts.authorUserId, users.id), eq(blogPosts.status, "published"))),
        ),
      ),
    );
  const taken = new Set<string>();
  const list: AuthorRow[] = [];
  for (const row of rows) {
    const key = blogAuthorKey({
      email: row.email,
      handle: row.handle,
      personName: joinTrainerName(row.firstName, row.lastName),
      trainerSlug: row.slug,
    });
    let nick = key.nick;
    if (!nick || taken.has(nick)) {
      nick = key.aliases.find((alias) => !taken.has(alias)) ?? "";
    }
    if (!nick) continue;
    const aliases = [
      ...new Set(
        [key.nick, ...key.aliases].filter((item) => item && item !== nick && !taken.has(item)),
      ),
    ];
    taken.add(nick);
    for (const alias of aliases) taken.add(alias);
    const published = row.status === "published";
    list.push({
      nick,
      label: key.label,
      mention: published && key.mention,
      mentionNick: published ? key.mentionNick : "",
      aliases,
      trainerSlug: published ? row.slug : "",
      clubSlug: "",
      clubPhoto: "",
      clubAbout: "",
      userId: row.userId,
    });
  }
  const clubs = await getDb()
    .select({
      userId: users.id,
      email: users.email,
      name: clubBranches.name,
      slug: catalogProfiles.slug,
      status: catalogProfiles.status,
      about: clubBranches.about,
      logoPath: clubBranches.logoPath,
    })
    .from(blogPosts)
    .innerJoin(clubBranches, eq(clubBranches.profileId, blogPosts.clubProfileId))
    .innerJoin(users, eq(users.id, blogPosts.authorUserId))
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(eq(blogPosts.status, "published"));
  for (const row of clubs) {
    if (list.some((item) => item.userId === row.userId && item.clubSlug === row.slug)) continue;
    const key = blogAuthorKey({
      email: row.email,
      personName: row.name,
      trainerSlug: row.slug,
    });
    let nick = key.nick;
    if (!nick || taken.has(nick)) nick = key.aliases.find((alias) => !taken.has(alias)) ?? "";
    if (!nick) continue;
    taken.add(nick);
    list.push({
      nick,
      label: key.label,
      mention: row.status === "published" && key.mention,
      mentionNick: row.status === "published" ? key.mentionNick : "",
      aliases: key.aliases.filter((alias) => alias !== nick && !taken.has(alias)),
      trainerSlug: "",
      clubSlug: row.status === "published" ? row.slug : "",
      clubPhoto: row.logoPath,
      clubAbout: row.about,
      userId: row.userId,
    });
  }
  authorCache = { at: Date.now(), rows: list };
  return list;
}

let mentionCache: { at: number; rows: BlogMention[] } | null = null;

export async function listBlogMentions(): Promise<BlogMention[]> {
  if (mentionCache && Date.now() - mentionCache.at < 60_000) return mentionCache.rows;
  const rows = await getDb()
    .select({
      email: users.email,
      handle: trainerProfiles.instagramHandle,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      slug: trainerProfiles.slug,
      photos: trainerProfiles.photos,
      avatarPath: trainerProfiles.avatarPath,
      accountAvatar: users.avatarPath,
    })
    .from(trainerProfiles)
    .innerJoin(users, eq(users.id, trainerProfiles.ownerUserId))
    .where(eq(trainerProfiles.status, "published"));
  const seen = new Set<string>();
  const list: BlogMention[] = [];
  for (const row of [...rows].sort((left, right) => left.slug.localeCompare(right.slug))) {
    if (isUnlistedTrainer(row.slug)) continue;
    const nick = trainerMentionToken({
      email: row.email,
      handle: row.handle,
      slug: row.slug,
    });
    if (!nick || seen.has(nick)) continue;
    seen.add(nick);
    list.push({
      nick,
      firstName: row.firstName.trim(),
      lastName: row.lastName.trim(),
      avatar: cleanPhoto(
        row.photos.find((item) => item.trim()) || row.avatarPath || row.accountAvatar,
      ),
      slug: row.slug,
    });
  }
  list.sort((left, right) => blogMentionName(left).localeCompare(blogMentionName(right), "ru"));
  mentionCache = { at: Date.now(), rows: list };
  return list;
}

async function mentionFaces(nicks: readonly string[]) {
  if (nicks.length === 0) return [];
  const want = new Set(nicks);
  return (await listBlogMentions()).filter((person) => want.has(person.nick));
}

export async function listBlogMentionNicks() {
  return (await listBlogMentions()).map((person) => person.nick);
}

export async function listBlogAuthors(): Promise<BlogAuthorCard[]> {
  const authors = await loadAuthors();
  if (authors.length === 0) return [];
  const posted = await getDb()
    .select({ authorUserId: blogPosts.authorUserId, total: count() })
    .from(blogPosts)
    .where(eq(blogPosts.status, "published"))
    .groupBy(blogPosts.authorUserId);
  const totals = new Map(posted.map((row) => [row.authorUserId, Number(row.total) || 0]));
  const ids = authors.map((author) => author.userId);
  if (ids.length === 0) return [];
  const profiles = await getDb()
    .select({
      ownerUserId: trainerProfiles.ownerUserId,
      status: trainerProfiles.status,
      verified: trainerProfiles.verified,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      headline: trainerProfiles.headline,
      bio: trainerProfiles.bio,
      about: trainerProfiles.about,
      sports: trainerProfiles.sports,
      city: trainerProfiles.city,
      photos: trainerProfiles.photos,
      avatarPath: trainerProfiles.avatarPath,
      accountAvatar: users.avatarPath,
      emailVerifiedAt: users.emailVerifiedAt,
      phoneVerifiedAt: users.phoneVerifiedAt,
    })
    .from(trainerProfiles)
    .innerJoin(users, eq(users.id, trainerProfiles.ownerUserId))
    .where(inArray(trainerProfiles.ownerUserId, ids));
  const face = new Map<string, (typeof profiles)[number]>();
  for (const row of profiles) {
    if (!row.ownerUserId) continue;
    const current = face.get(row.ownerUserId);
    if (!current || (current.status !== "published" && row.status === "published")) {
      face.set(row.ownerUserId, row);
    }
  }
  return authors
    .flatMap((author) => {
      const postCount = totals.get(author.userId) ?? 0;
      if (postCount === 0) return [];
      const card = face.get(author.userId);
      const name = card
        ? joinTrainerName(card.firstName, card.lastName) || author.label
        : author.label;
      return [
        {
          nick: author.nick,
          label: name,
          trainerSlug: author.trainerSlug,
          clubSlug: author.clubSlug,
          postCount,
          practice: card ? card.headline.trim() || practiceLine(card.sports) : "",
          mentionNick: author.mention ? author.mentionNick : "",
          city: card?.city.trim() ?? "",
          about: card ? aboutSnippet(card.bio, card.about) : aboutSnippet(author.clubAbout, []),
          photo: cleanPhoto(
            card?.photos.find((item) => item.trim()) || card?.avatarPath || card?.accountAvatar || author.clubPhoto,
          ),
          trusted: card
            ? trainerAccountReady({
                verified: card.verified,
                emailVerifiedAt: card.emailVerifiedAt,
                phoneVerifiedAt: card.phoneVerifiedAt,
              })
            : false,
        },
      ];
    })
    .sort((a, b) => b.postCount - a.postCount || a.label.localeCompare(b.label, "ru"));
}

export async function getBlogAuthor(nick: string, tag = "") {
  const key = nick.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{0,59}$/.test(key)) return null;
  const author = (await loadAuthors()).find(
    (item) => item.nick === key || item.aliases.includes(key),
  );
  if (!author) return null;
  const theme = tag.trim().toLowerCase();
  const db = getDb();
  const themed = /^[a-z0-9-]{1,60}$/.test(theme)
    ? exists(
        db
          .select({ postId: blogPostTags.postId })
          .from(blogPostTags)
          .innerJoin(blogTags, eq(blogTags.id, blogPostTags.tagId))
          .where(
            and(
              eq(blogPostTags.postId, blogPosts.id),
              eq(blogTags.slug, theme),
            ),
          ),
      )
    : undefined;
  const rows = await db
    .select(postSelect)
    .from(blogPosts)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, blogPosts.trainerProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, blogPosts.clubProfileId))
    .leftJoin(clubAuthor, eq(clubAuthor.id, blogPosts.clubProfileId))
    .innerJoin(users, eq(users.id, blogPosts.authorUserId))
    .where(
      and(eq(blogPosts.authorUserId, author.userId), eq(blogPosts.status, "published"), themed),
    )
    .orderBy(desc(blogPosts.publishedAt))
    .limit(60);
  const [card] = await getDb()
    .select({
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      headline: trainerProfiles.headline,
      bio: trainerProfiles.bio,
      about: trainerProfiles.about,
      sports: trainerProfiles.sports,
      city: trainerProfiles.city,
      photos: trainerProfiles.photos,
      avatarPath: trainerProfiles.avatarPath,
      accountAvatar: users.avatarPath,
    })
    .from(trainerProfiles)
    .innerJoin(blogPosts, eq(blogPosts.trainerProfileId, trainerProfiles.id))
    .innerJoin(users, eq(users.id, blogPosts.authorUserId))
    .where(and(eq(blogPosts.authorUserId, author.userId), eq(blogPosts.status, "published")))
    .limit(1);
  const photo = cleanPhoto(
    card?.photos.find((item) => item.trim()) || card?.avatarPath || card?.accountAvatar || author.clubPhoto,
  );
  const catalog = await listAuthorBlogThemes(author.userId);
  return {
    nick: author.nick,
    label: author.label,
    trainerSlug: author.trainerSlug,
    clubSlug: author.clubSlug,
    tiles: await tilesFrom(rows),
    themes: catalog.themes,
    total: catalog.total,
    profile: {
      name: card ? joinTrainerName(card.firstName, card.lastName) || author.label : author.label,
      practice: card ? card.headline.trim() || practiceLine(card.sports) : "",
      nick: author.mention ? author.mentionNick : "",
      about: card ? aboutSnippet(card.bio, card.about) : aboutSnippet(author.clubAbout, []),
      city: card?.city.trim() ?? "",
      photo,
    },
  };
}

/** Staff, the author, and the profile owner do not add a view. */
export function blogViewSkipped(
  actor: { id: string; roles: readonly UserRole[] } | null,
  authorUserId: string,
  ownerUserId: string | null,
) {
  return contactClickIgnored(actor, authorUserId) || contactClickIgnored(actor, ownerUserId);
}

export async function recordBlogPostView(
  postId: string,
  actor: { id: string; roles: readonly UserRole[] } | null,
  arrival: { referrer?: string | null; src?: string | null } = {},
) {
  if (!UUID.test(postId)) return;
  const db = getDb();
  const [post] = await db
    .select({
      id: blogPosts.id,
      authorUserId: blogPosts.authorUserId,
      ownerUserId: trainerProfiles.ownerUserId,
    })
    .from(blogPosts)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, blogPosts.trainerProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, blogPosts.clubProfileId))
    .leftJoin(clubAuthor, eq(clubAuthor.id, blogPosts.clubProfileId))
    .where(and(eq(blogPosts.id, postId), eq(blogPosts.status, "published")))
    .limit(1);
  if (!post || blogViewSkipped(actor, post.authorUserId, post.ownerUserId)) return;
  const visitor = visitorId();
  if (!/^[0-9a-f-]{36}$/i.test(visitor)) return;
  const limit = await consumeRateLimit(`blog:view:${visitor}`, 10 * 60_000, 40);
  if (!limit.ok) return;
  const source = visitSource({ referrer: arrival.referrer, src: arrival.src });
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${post.id}), hashtext(${visitor}))`);
    const [last] = await tx
      .select({ seenAt: blogPostViews.seenAt })
      .from(blogPostViews)
      .where(and(eq(blogPostViews.postId, post.id), eq(blogPostViews.visitorId, visitor)))
      .orderBy(desc(blogPostViews.seenAt))
      .limit(1);
    if (!visitCountsAsNew(last?.seenAt.getTime() ?? null, Date.now())) return;
    await tx.insert(blogPostViews).values({
      id: randomUUID(),
      postId: post.id,
      visitorId: visitor,
      day: minskToday(),
      seenAt: new Date(),
      source,
    });
  });
}

export type BlogSubmission = BlogTile & {
  authorLogin: string;
  trainerName: string;
  moderationNote: string;
  updatedAt: string;
  pageSlug: string;
};

export async function listBlogSubmissions(): Promise<BlogSubmission[]> {
  await ensureClubBlogAuthor();
  const rows = await getDb()
    .select({ ...postSelect, submission: submissionForList })
    .from(blogPosts)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, blogPosts.trainerProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, blogPosts.clubProfileId))
    .leftJoin(clubAuthor, eq(clubAuthor.id, blogPosts.clubProfileId))
    .innerJoin(users, eq(users.id, blogPosts.authorUserId))
    .orderBy(desc(blogPosts.updatedAt));
  const tiles = await tilesFrom(rows);
  return tiles.map((tile, index) => {
    const row = rows[index];
    const copy = row.status === "published" ? readBlogSubmission(row.submission, row.id) : null;
    const preview = copy?.state === "pending" ? copy : null;
    const title = preview?.title || tile.title;
    return {
      ...tile,
      title,
      lead: preview ? leadOf(title, preview.dek, EMPTY_BLOG_DOCUMENT) : tile.lead,
      coverPath: preview ? preview.coverPath : tile.coverPath,
      coverFocus: preview?.coverFocus || tile.coverFocus,
      review: copy?.state ?? "",
      authorLogin: displayAccountLogin(row.email, row.phone),
      trainerName: joinTrainerName(row.firstName ?? "", row.lastName ?? "") || tile.authorNick,
      moderationNote: row.moderationNote,
      updatedAt: row.updatedAt.toISOString(),
      pageSlug: row.trainerSlug,
      path: row.status === "draft" ? null : blogArticlePath(row.categorySlug, row.slug),
    };
  });
}

export async function moderateBlogPost(
  user: SessionUser,
  postId: string,
  decision: "published" | "rejected",
  note: string,
) {
  assertStaff(user.roles);
  if (!UUID.test(postId)) throw new AuthError("Статья не найдена.", "VALIDATION");
  const trimmed = note.trim();
  if (decision === "rejected" && trimmed.length < 5) {
    throw new AuthError("Напишите комментарий автору, хотя бы 5 символов.", "VALIDATION");
  }
  const [row] = await getDb()
    .select({
      id: blogPosts.id,
      title: blogPosts.title,
      dek: blogPosts.dek,
      coverPath: blogPosts.coverPath,
      coverFocus: blogPosts.coverFocus,
      body: blogPosts.body,
      status: blogPosts.status,
      submission: blogPosts.submission,
      authorUserId: blogPosts.authorUserId,
      publishedAt: blogPosts.publishedAt,
      categorySlug: blogPosts.categorySlug,
      slug: blogPosts.slug,
      trainerSlug: trainerProfiles.slug,
      email: users.email,
      emailVerifiedAt: users.emailVerifiedAt,
    })
    .from(blogPosts)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, blogPosts.trainerProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, blogPosts.clubProfileId))
    .leftJoin(clubAuthor, eq(clubAuthor.id, blogPosts.clubProfileId))
    .innerJoin(users, eq(users.id, blogPosts.authorUserId))
    .where(eq(blogPosts.id, postId))
    .limit(1);
  if (!row || row.status === "draft") throw new AuthError("Статья не найдена.", "VALIDATION");
  const working = row.status === "published" ? readBlogSubmission(row.submission, row.id) : null;
  if (working?.state === "pending") {
    if (decision === "rejected") {
      await getDb()
        .update(blogPosts)
        .set({
          submission: { ...working, state: "rejected", note: trimmed },
          updatedAt: new Date(),
        })
        .where(eq(blogPosts.id, row.id));
      return {
        title: working.title || row.title || "Без названия",
        status: "published" as const,
        update: true,
        email: row.email,
        emailVerifiedAt: row.emailVerifiedAt,
        trainerSlug: row.trainerSlug,
        authorUserId: row.authorUserId,
        path: publicPath("published", row.categorySlug, row.slug),
        note: trimmed,
      };
    }
    const preferred = working.slug || blogSlugFromTitle(working.title) || "post";
    const slug = await freeSlug(working.categorySlug, preferred, row.id);
    const title = sanitizeBlogTitle(working.title);
    const coverPath = isOwnBlogImage(working.coverPath, row.id) ? working.coverPath : "";
    const point = readCoverFocus(working.coverFocus);
    await getDb()
      .update(blogPosts)
      .set({
        title,
        dek: sanitizeBlogDek(working.dek),
        coverPath,
        coverFocus: coverPath ? coverFocusValue(point.x, point.y) : "50 50",
        categorySlug: working.categorySlug,
        slug,
        body: sanitizeBlogDocument(working.body, row.id),
        status: "published",
        moderationNote: "",
        submission: null,
        publishedAt: row.publishedAt ?? new Date(),
        updatedAt: new Date(),
      })
      .where(eq(blogPosts.id, row.id));
    await replacePostTags(row.id, working.tags);
    await captureBlogRevision(row.id, user.id, "staff");
    await syncPublishedPostMentions(row.id);
    if (row.coverPath && row.coverPath !== coverPath) {
      const file = mediaFile(row.id, row.coverPath);
      if (file) await removeImageSet(file);
    }
    return {
      title: title || "Без названия",
      status: "published" as const,
      update: true,
      email: row.email,
      emailVerifiedAt: row.emailVerifiedAt,
      trainerSlug: row.trainerSlug,
      authorUserId: row.authorUserId,
      path: publicPath("published", working.categorySlug, slug),
      note: "",
    };
  }
  if (decision === "published" && row.slug) {
    const [clash] = await getDb()
      .select({ id: blogPosts.id })
      .from(blogPosts)
      .where(
        and(
          eq(blogPosts.categorySlug, row.categorySlug),
          eq(blogPosts.slug, row.slug),
          ne(blogPosts.id, row.id),
          inArray(blogPosts.status, ["published", "hidden"]),
        ),
      )
      .limit(1);
    if (clash) {
      throw new AuthError(
        "Такой адрес уже занят другой статьёй. Автор может отправить её ещё раз.",
        "VALIDATION",
      );
    }
  }
  const status: BlogStatus = decision;
  await getDb()
    .update(blogPosts)
    .set({
      status,
      moderationNote: decision === "rejected" ? trimmed : "",
      publishedAt: decision === "published" ? (row.publishedAt ?? new Date()) : row.publishedAt,
      submission: null,
      updatedAt: new Date(),
    })
    .where(eq(blogPosts.id, row.id));
  await captureBlogRevision(row.id, user.id, "staff");
  await syncPublishedPostMentions(row.id);
  return {
    title: row.title || "Без названия",
    status,
    update: false,
    email: row.email,
    emailVerifiedAt: row.emailVerifiedAt,
    trainerSlug: row.trainerSlug,
    authorUserId: row.authorUserId,
    path: publicPath(status, row.categorySlug, row.slug),
    note: decision === "rejected" ? trimmed : "",
  };
}

export async function listBlogSitemapEntries() {
  const rows = await getDb()
    .select({
      categorySlug: blogPosts.categorySlug,
      slug: blogPosts.slug,
      title: blogPosts.title,
      coverPath: blogPosts.coverPath,
      updatedAt: blogPosts.updatedAt,
    })
    .from(blogPosts)
    .where(eq(blogPosts.status, "published"));
  return rows.map((row) => ({
    path: row.categorySlug ? `/blog/${row.categorySlug}/${row.slug}` : `/blog/${row.slug}`,
    categoryPath: row.categorySlug ? `/blog/${row.categorySlug}` : "/blog",
    title: row.title,
    coverPath: row.coverPath,
    updatedAt: row.updatedAt,
  }));
}

export async function listBlogAuthorPaths() {
  return (await listBlogAuthors()).map((author) => `/blog/author/${author.nick}`);
}
