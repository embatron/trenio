import { and, desc, eq, inArray } from "drizzle-orm";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { optionalAuthMiddleware, requireAuthMiddleware } from "@/auth/middleware";
import type { SessionUser } from "@/auth/service";
import { getDb } from "@/db";
import {
  catalogProfiles,
  clubBranches,
  clubMemberships,
  clubReviews,
  trainerProfiles,
  users,
  type ClubReviewMessage,
} from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { storedGivenName } from "@/lib/auth/login-name";
import { publishedAuthorSlug, type ReviewStatus } from "@/lib/catalog/trainer-reviews";
import { reviewPlainText, sanitizeReviewHtml } from "@/lib/catalog/review-html";
import { logCaught, writeLog } from "@/lib/log/logger";
import { claimReviewImages, discardReviewImages, reviewImagesByReview } from "@/lib/reviews/attach";
import { REVIEW_IMAGE_MAX_COUNT } from "@/lib/reviews/images";
import { clubLogoSrc } from "./cover";
import { CLUB_PATH_SLUG } from "./model";

const slugSchema = z
  .string()
  .trim()
  .regex(CLUB_PATH_SLUG);
const reviewTextSchema = z
  .string()
  .trim()
  .max(8000)
  .transform(sanitizeReviewHtml)
  .refine((html) => {
    const length = reviewPlainText(html).length;
    return length >= 10 && length <= 1000;
  }, "Напишите от 10 до 1000 символов");

export type PublicClubReviewMessage = {
  role: "club" | "author";
  author: string;
  avatarPath: string;
  body: string;
  date: string;
};

export type PublicClubReview = {
  id: string;
  author: string;
  authorSlug: string | null;
  avatarPath: string;
  date: string;
  rating: number;
  text: string;
  messages: PublicClubReviewMessage[];
  images: { id: string }[];
  isMine: boolean;
};

export type ClubReviewSummary = {
  value: string;
  ratingCount: number;
  reviewCount: number;
};

export type ClubReviewState = {
  reviews: PublicClubReview[];
  summary: ClubReviewSummary;
  ownStatus: ReviewStatus | null;
  ownComment: string | null;
  isOwner: boolean;
};

const dateFormat = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const emptyState: ClubReviewState = {
  reviews: [],
  summary: { value: "0", ratingCount: 0, reviewCount: 0 },
  ownStatus: null,
  ownComment: null,
  isOwner: false,
};

function authorName(user: SessionUser) {
  const given = storedGivenName(user.firstName, user.email);
  const last = user.lastName?.trim();
  const name = last ? `${given} ${last.slice(0, 1)}.` : given;
  return name.slice(0, 120);
}

function summarize(rows: Array<{ rating: number }>): ClubReviewSummary {
  if (rows.length === 0) return { value: "0", ratingCount: 0, reviewCount: 0 };
  const total = rows.reduce((sum, row) => sum + row.rating, 0);
  return {
    value: (total / rows.length).toFixed(1),
    ratingCount: rows.length,
    reviewCount: rows.length,
  };
}

function storedThread(row: {
  messages: ClubReviewMessage[] | null;
  reply: string | null;
  repliedAt: Date | null;
  createdAt: Date;
}): ClubReviewMessage[] {
  const raw = Array.isArray(row.messages) ? row.messages : [];
  const parsed = raw.flatMap((item) => {
    if (!item || (item.role !== "club" && item.role !== "author") || !item.body?.trim()) return [];
    return [{ role: item.role, body: item.body.trim(), at: item.at || row.createdAt.toISOString() }];
  });
  if (parsed.length) return parsed;
  if (row.reply?.trim()) {
    return [{ role: "club", body: row.reply.trim(), at: (row.repliedAt ?? row.createdAt).toISOString() }];
  }
  return [];
}

async function clubBySlug(slug: string) {
  const [row] = await getDb()
    .select({
      profileId: catalogProfiles.id,
      status: catalogProfiles.status,
      name: clubBranches.name,
      logoPath: clubBranches.logoPath,
    })
    .from(catalogProfiles)
    .innerJoin(clubBranches, eq(clubBranches.profileId, catalogProfiles.id))
    .where(and(eq(catalogProfiles.slug, slug), eq(catalogProfiles.kind, "club_branch")))
    .limit(1);
  return row;
}

async function ownerMembership(profileId: string, userId: string) {
  const [row] = await getDb()
    .select({ role: clubMemberships.role })
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.profileId, profileId),
        eq(clubMemberships.userId, userId),
        eq(clubMemberships.status, "active"),
        eq(clubMemberships.role, "owner"),
      ),
    )
    .limit(1);
  return row;
}

export const listClubReviewsFn = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ slug: slugSchema }))
  .handler(async ({ data, context }): Promise<ClubReviewState> => {
    const db = getDb();
    const club = await clubBySlug(data.slug);
    if (!club) return emptyState;

    const rows = await db
      .select({ review: clubReviews, avatarPath: users.avatarPath })
      .from(clubReviews)
      .leftJoin(users, eq(users.id, clubReviews.userId))
      .where(eq(clubReviews.clubSlug, data.slug))
      .orderBy(desc(clubReviews.createdAt));

    const published = rows.filter((row) => row.review.status === "published");
    const authorIds = [...new Set(published.map((row) => row.review.userId))];
    const authorProfiles =
      authorIds.length === 0
        ? []
        : await db
            .select({
              ownerUserId: trainerProfiles.ownerUserId,
              slug: trainerProfiles.slug,
              status: trainerProfiles.status,
              updatedAt: trainerProfiles.updatedAt,
            })
            .from(trainerProfiles)
            .where(
              and(inArray(trainerProfiles.ownerUserId, authorIds), eq(trainerProfiles.status, "published")),
            );
    const own = context.user ? rows.find((row) => row.review.userId === context.user?.id) : undefined;
    const photos = await reviewImagesByReview(
      "club",
      published.map((row) => row.review.id),
    );
    const clubFace = club.logoPath.split("?")[0] ?? "";
    const reviews: PublicClubReview[] = published.map((row) => {
      const avatarPath = row.avatarPath ?? "";
      return {
        id: row.review.id,
        author: row.review.authorName,
        authorSlug: publishedAuthorSlug(authorProfiles, row.review.userId, data.slug),
        avatarPath,
        date: dateFormat.format(row.review.createdAt),
        rating: row.review.rating,
        text: row.review.body,
        messages: storedThread(row.review).map((message) => ({
          role: message.role,
          author: message.role === "club" ? club.name : row.review.authorName,
          avatarPath: message.role === "club" ? clubFace : avatarPath,
          body: message.body,
          date: dateFormat.format(new Date(message.at)),
        })),
        images: photos.get(row.review.id) ?? [],
        isMine: context.user?.id === row.review.userId,
      };
    });
    const isOwner = Boolean(context.user && (await ownerMembership(club.profileId, context.user.id)));

    return {
      reviews,
      summary: summarize(published.map((row) => row.review)),
      ownStatus: (own?.review.status ?? null) as ReviewStatus | null,
      ownComment: own?.review.status === "rejected" ? own.review.moderationNote : null,
      isOwner,
    };
  });

export const createClubReviewFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: slugSchema,
      rating: z.number().int().min(1).max(5),
      text: reviewTextSchema,
      images: z.array(z.string().uuid()).max(REVIEW_IMAGE_MAX_COUNT).default([]),
    }),
  )
  .handler(async ({ data, context }) => {
    const club = await clubBySlug(data.slug);
    if (!club || club.status !== "published") {
      throw new AuthError("Клуб не найден.", "VALIDATION");
    }
    if (await ownerMembership(club.profileId, context.user.id)) {
      throw new AuthError("Нельзя оставить отзыв о своём клубе.", "VALIDATION");
    }

    const inserted = await getDb()
      .insert(clubReviews)
      .values({
        clubSlug: data.slug,
        userId: context.user.id,
        authorName: authorName(context.user),
        rating: data.rating,
        body: data.text,
        status: "pending",
      })
      .onConflictDoNothing({ target: [clubReviews.clubSlug, clubReviews.userId] })
      .returning({ id: clubReviews.id });

    if (inserted.length === 0) {
      await discardReviewImages(context.user.id, data.images);
      throw new AuthError("Вы уже оставили отзыв об этом клубе.", "VALIDATION");
    }
    try {
      await claimReviewImages(context.user.id, inserted[0].id, "club", data.images);
    } catch (error) {
      await getDb().delete(clubReviews).where(eq(clubReviews.id, inserted[0].id));
      await discardReviewImages(context.user.id, data.images);
      throw error;
    }

    void writeLog({
      level: "info",
      domain: "form",
      action: "form.review",
      outcome: "success",
      message: "Отзыв о клубе отправлен на модерацию.",
      actorUserId: context.user.id,
      subject: context.user.email,
      target: data.slug,
      context: { rating: data.rating, images: data.images.length },
    });
    return { ok: true as const };
  });

export const replyToClubReviewFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      id: z.string().uuid(),
      reply: z.string().trim().min(10, "Напишите хотя бы 10 символов").max(1000),
    }),
  )
  .handler(async ({ data, context }) => {
    const db = getDb();
    const [review] = await db.select().from(clubReviews).where(eq(clubReviews.id, data.id)).limit(1);
    if (!review || review.status !== "published") {
      throw new AuthError("Ответить можно на опубликованный отзыв.", "VALIDATION");
    }
    const club = await clubBySlug(review.clubSlug);
    if (!club) throw new AuthError("Клуб не найден.", "VALIDATION");
    const isOwner = Boolean(await ownerMembership(club.profileId, context.user.id));
    const isAuthor = review.userId === context.user.id;
    const thread = storedThread(review);
    const lastRole = thread.at(-1)?.role ?? "author";
    let role: ClubReviewMessage["role"];
    if (isOwner && !isAuthor && lastRole !== "club") role = "club";
    else if (isAuthor && !isOwner && lastRole === "club") role = "author";
    else throw new AuthError("Сейчас ответить нельзя.", "FORBIDDEN");

    const now = new Date();
    const next: ClubReviewMessage[] = [...thread, { role, body: data.reply, at: now.toISOString() }];
    await db
      .update(clubReviews)
      .set({
        messages: next,
        ...(role === "club" && !review.reply ? { reply: data.reply, repliedAt: now } : {}),
      })
      .where(eq(clubReviews.id, review.id));
    void writeLog({
      level: "info",
      domain: "form",
      action: "form.review",
      outcome: "success",
      message: role === "club" ? "Клуб ответил на отзыв." : "Автор ответил на отзыв о клубе.",
      actorUserId: context.user.id,
      subject: context.user.email,
      target: review.clubSlug,
    });
    return { ok: true as const };
  });

const REVIEW_STATUS_LABEL = {
  pending: "На модерации",
  published: "Опубликован",
  rejected: "Отклонён",
} as const;

const cabinetDate = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export type OwnClubReview = {
  id: string;
  author: string;
  avatarPath: string;
  clubName: string;
  clubSlug: string;
  clubAvatar: string;
  date: string;
  rating: number;
  text: string;
  status: ReviewStatus;
  statusLabel: string;
  messages: PublicClubReviewMessage[];
  canReply: boolean;
};

export type WrittenClubReview = {
  id: string;
  clubSlug: string;
  clubName: string;
  rating: number;
  body: string;
  status: ReviewStatus;
  moderationNote: string | null;
  createdAt: string;
};

async function memberClubs(userId: string) {
  return getDb()
    .select({
      profileId: clubMemberships.profileId,
      slug: catalogProfiles.slug,
      name: clubBranches.name,
      logoPath: clubBranches.logoPath,
      role: clubMemberships.role,
    })
    .from(clubMemberships)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubMemberships.profileId))
    .innerJoin(clubBranches, eq(clubBranches.profileId, clubMemberships.profileId))
    .where(and(eq(clubMemberships.userId, userId), eq(clubMemberships.status, "active")));
}

/** Reviews on every club of this account, newest first. */
export const listOwnClubReviewsFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }): Promise<OwnClubReview[]> => {
    try {
    const clubs = await memberClubs(context.user.id);
    if (clubs.length === 0) return [];
    const bySlug = new Map(clubs.map((club) => [club.slug, club]));
    const rows = await getDb()
      .select({ review: clubReviews, avatarPath: users.avatarPath })
      .from(clubReviews)
      .leftJoin(users, eq(users.id, clubReviews.userId))
      .where(inArray(clubReviews.clubSlug, clubs.map((club) => club.slug)))
      .orderBy(desc(clubReviews.createdAt));
    return rows.flatMap((row) => {
      const club = bySlug.get(row.review.clubSlug);
      if (!club) return [];
      const avatarPath = row.avatarPath ?? "";
      const clubAvatar = clubLogoSrc(club.logoPath);
      const thread = storedThread(row.review);
      return [{
        id: row.review.id,
        author: row.review.authorName,
        avatarPath,
        clubName: club.name,
        clubSlug: club.slug,
        clubAvatar,
        date: cabinetDate.format(row.review.createdAt),
        rating: row.review.rating,
        text: row.review.body,
        status: row.review.status as ReviewStatus,
        statusLabel: REVIEW_STATUS_LABEL[row.review.status as ReviewStatus],
        messages: thread.map((message) => ({
          role: message.role,
          author: message.role === "club" ? club.name : row.review.authorName,
          avatarPath: message.role === "club" ? clubAvatar : avatarPath,
          body: message.body,
          date: cabinetDate.format(new Date(message.at)),
        })),
        canReply:
          club.role === "owner" &&
          row.review.status === "published" &&
          thread.at(-1)?.role !== "club",
      }];
    });
    } catch (error) {
      logCaught("form", "form.review", error, { actorUserId: context.user.id });
      return [];
    }
  });

/** Club reviews this account wrote. */
export const listOwnWrittenClubReviewsFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }): Promise<WrittenClubReview[]> => {
    try {
    const rows = await getDb()
      .select({
        review: clubReviews,
        name: clubBranches.name,
      })
      .from(clubReviews)
      .innerJoin(catalogProfiles, eq(catalogProfiles.slug, clubReviews.clubSlug))
      .innerJoin(clubBranches, eq(clubBranches.profileId, catalogProfiles.id))
      .where(eq(clubReviews.userId, context.user.id))
      .orderBy(desc(clubReviews.createdAt));
    return rows.map((row) => ({
      id: row.review.id,
      clubSlug: row.review.clubSlug,
      clubName: row.name,
      rating: row.review.rating,
      body: row.review.body,
      status: row.review.status as ReviewStatus,
      moderationNote: row.review.moderationNote,
      createdAt: row.review.createdAt.toISOString(),
    }));
    } catch (error) {
      logCaught("form", "form.review", error, { actorUserId: context.user.id });
      return [];
    }
  });
