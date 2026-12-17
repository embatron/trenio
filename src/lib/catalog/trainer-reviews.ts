import { and, avg, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { optionalAuthMiddleware, requireAuthMiddleware } from "@/auth/middleware";
import type { SessionUser } from "@/auth/service";
import { getDb } from "@/db";
import { trainerProfiles, trainerReviews, users, type TrainerReviewMessage } from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { storedGivenName } from "@/lib/auth/login-name";
import { writeLog } from "@/lib/log/logger";
import { publishCabinet } from "@/lib/messages/live-hub";
import { isStaff } from "@/lib/auth/roles";
import { getPublishedTrainer } from "@/lib/catalog/published-trainers";
import { reviewPlainText, sanitizeReviewHtml } from "@/lib/catalog/review-html";
import { joinTrainerName } from "@/lib/catalog/trainer-name";
import { recordReviewNotices, recordReviewReplyNotice } from "@/lib/notices/service";
import { trainerAccountReady } from "@/lib/catalog/trainer-verified";
import { emptyTrainerInterest, loadTrainerInterest } from "@/lib/catalog/trainer-interest";
import { notifyAuthorAboutReview, notifyReviewReply, notifyStaffAboutReview, notifyTrainerAboutPublishedReview } from "@/lib/catalog/review-mail.server";
import { claimReviewImages, discardReviewImages, reviewImagesByReview } from "@/lib/reviews/attach";
import { MESSAGE_ATTACHMENT_MAX_COUNT } from "@/lib/messages/attachments";
import { recentReviewStart, type TrainerRatingSnapshot } from "@/lib/catalog/trainer-popularity";

export const REVIEW_STATUSES = ["pending", "published", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

const slugSchema = z.string().trim().min(1).max(80);
const reviewTextSchema = z
  .string()
  .trim()
  .max(8000)
  .transform(sanitizeReviewHtml)
  .refine((html) => {
    const length = reviewPlainText(html).length;
    return length >= 10 && length <= 1000;
  }, "Напишите от 10 до 1000 символов");

export type PublicReviewMessage = {
  role: "trainer" | "author";
  author: string;
  avatarPath: string;
  body: string;
  date: string;
};

export type PublicTrainerReview = {
  id: string;
  author: string;
  /** Published profile of the author, when that person is another trainer. */
  authorSlug: string | null;
  avatarPath: string;
  date: string;
  rating: number;
  text: string;
  messages: PublicReviewMessage[];
  images: { id: string }[];
  isMine: boolean;
};

export type AuthorProfileLink = {
  ownerUserId: string | null;
  slug: string;
  status: string;
  updatedAt: Date;
};

/** The author's own published page. The profile under review is not a link to itself. */
export function publishedAuthorSlug(
  profiles: AuthorProfileLink[],
  authorId: string,
  pageSlug: string,
) {
  let best: AuthorProfileLink | null = null;
  for (const profile of profiles) {
    if (
      profile.ownerUserId !== authorId ||
      profile.status !== "published" ||
      profile.slug === pageSlug
    )
      continue;
    if (!best || profile.updatedAt > best.updatedAt) best = profile;
  }
  return best?.slug ?? null;
}

export type TrainerReviewSummary = {
  value: string;
  ratingCount: number;
  reviewCount: number;
};

const dateFormat = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

function storedThread(row: {
  messages: TrainerReviewMessage[] | null;
  reply: string | null;
  repliedAt: Date | null;
  createdAt: Date;
}): TrainerReviewMessage[] {
  const raw = Array.isArray(row.messages) ? row.messages : [];
  const parsed = raw.flatMap((item) => {
    if (!item || (item.role !== "trainer" && item.role !== "author") || !item.body?.trim()) return [];
    return [{ role: item.role, body: item.body.trim(), at: item.at || row.createdAt.toISOString() }];
  });
  if (parsed.length) return parsed;
  if (row.reply?.trim()) {
    return [{ role: "trainer", body: row.reply.trim(), at: (row.repliedAt ?? row.createdAt).toISOString() }];
  }
  return [];
}

function publicMessages(
  row: {
    authorName: string;
    messages: TrainerReviewMessage[] | null;
    reply: string | null;
    repliedAt: Date | null;
    createdAt: Date;
  },
  faces: { author: string; trainer: string },
): PublicReviewMessage[] {
  return storedThread(row).map((message) => ({
    role: message.role,
    author: message.role === "trainer" ? "Тренер" : row.authorName,
    avatarPath: message.role === "trainer" ? faces.trainer : faces.author,
    body: message.body,
    date: dateFormat.format(new Date(message.at)),
  }));
}

function profileFace(row: { photos: string[] | null; avatarPath: string } | undefined) {
  return (row?.photos?.[0] || row?.avatarPath || "").split("?")[0];
}

function authorName(user: SessionUser) {
  const given = storedGivenName(user.firstName, user.email);
  const last = user.lastName?.trim();
  const name = last ? `${given} ${last.slice(0, 1)}.` : given;
  return name.slice(0, 120);
}

function summarize(rows: Array<{ rating: number }>): TrainerReviewSummary {
  if (rows.length === 0) {
    return { value: "0", ratingCount: 0, reviewCount: 0 };
  }
  const total = rows.reduce((sum, row) => sum + row.rating, 0);
  return {
    value: (total / rows.length).toFixed(1),
    ratingCount: rows.length,
    reviewCount: rows.length,
  };
}

export const listTrainerRatingSummariesFn = createServerFn({ method: "GET" }).handler(async () => {
  const recentSince = recentReviewStart();
  const [rows, interest] = await Promise.all([
    getDb()
      .select({
        slug: trainerReviews.trainerSlug,
        reviews: count(),
        positiveReviews: sql<number>`count(*) filter (where ${trainerReviews.rating} >= 4)`,
        recentPositiveReviews: sql<number>`count(*) filter (
          where ${and(gte(trainerReviews.rating, 4), gte(trainerReviews.createdAt, recentSince))}
        )`,
        average: avg(trainerReviews.rating),
      })
      .from(trainerReviews)
      .where(eq(trainerReviews.status, "published"))
      .groupBy(trainerReviews.trainerSlug),
    loadTrainerInterest(),
  ]);

  const summaries: Record<string, TrainerRatingSnapshot> = {};
  const blank = (slug: string): TrainerRatingSnapshot => ({
    rating: "0",
    reviews: 0,
    positiveReviews: 0,
    recentPositiveReviews: 0,
    ...(interest[slug] ?? emptyTrainerInterest),
  });
  for (const slug of Object.keys(interest)) summaries[slug] = blank(slug);
  for (const row of rows) {
    const reviews = Number(row.reviews);
    const positiveReviews = Number(row.positiveReviews);
    const recentPositiveReviews = Number(row.recentPositiveReviews);
    const average = Number(row.average);
    if (!Number.isFinite(reviews) || reviews <= 0 || !Number.isFinite(average)) continue;
    summaries[row.slug] = {
      ...blank(row.slug),
      rating: average.toFixed(1),
      reviews,
      positiveReviews: Number.isFinite(positiveReviews) ? positiveReviews : 0,
      recentPositiveReviews: Number.isFinite(recentPositiveReviews) ? recentPositiveReviews : 0,
    };
  }
  return summaries;
});

export const listTrainerReviewsFn = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ slug: slugSchema }))
  .handler(async ({ data, context }) => {
    const db = getDb();
    const [rows, profile] = await Promise.all([
      db
        .select({ review: trainerReviews, avatarPath: users.avatarPath })
        .from(trainerReviews)
        .leftJoin(users, eq(users.id, trainerReviews.userId))
        .where(eq(trainerReviews.trainerSlug, data.slug))
        .orderBy(desc(trainerReviews.createdAt)),
      db
        .select({
          ownerUserId: trainerProfiles.ownerUserId,
          avatarPath: trainerProfiles.avatarPath,
          photos: trainerProfiles.photos,
        })
        .from(trainerProfiles)
        .where(eq(trainerProfiles.slug, data.slug))
        .limit(1)
        .then((found) => found[0]),
    ]);
    if (!profile && !getPublishedTrainer(data.slug)) {
      return {
        reviews: [] as PublicTrainerReview[],
        summary: summarize([]),
        isOwner: false,
      };
    }

    const trainerAvatar = profileFace(profile);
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
              and(
                inArray(trainerProfiles.ownerUserId, authorIds),
                eq(trainerProfiles.status, "published"),
              ),
            );
    const own = context.user ? rows.find((row) => row.review.userId === context.user?.id) : undefined;
    const photos = await reviewImagesByReview(
      "trainer",
      published.map((row) => row.review.id),
    );
    const reviews: PublicTrainerReview[] = published.map((row) => {
      const avatarPath = row.avatarPath ?? "";
      return {
        id: row.review.id,
        author: row.review.authorName,
        authorSlug: publishedAuthorSlug(authorProfiles, row.review.userId, data.slug),
        avatarPath,
        date: dateFormat.format(row.review.createdAt),
        rating: row.review.rating,
        text: row.review.body,
        messages: publicMessages(row.review, { author: avatarPath, trainer: trainerAvatar }),
        images: photos.get(row.review.id) ?? [],
        isMine: context.user?.id === row.review.userId,
      };
    });

    const isOwner = Boolean(context.user && profile?.ownerUserId === context.user.id);

    return {
      reviews,
      summary: summarize(published.map((row) => row.review)),
      ownStatus: (own?.review.status ?? null) as ReviewStatus | null,
      ownComment: own?.review.status === "rejected" ? own.review.moderationNote : null,
      isOwner,
    };
  });

export const createTrainerReviewFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: slugSchema,
      rating: z.number().int().min(1).max(5),
      text: reviewTextSchema,
      images: z.array(z.string().uuid()).max(MESSAGE_ATTACHMENT_MAX_COUNT).default([]),
    }),
  )
  .handler(async ({ data, context }) => {
    const [card] = await getDb()
      .select({
        id: trainerProfiles.id,
        ownerUserId: trainerProfiles.ownerUserId,
        status: trainerProfiles.status,
        verified: trainerProfiles.verified,
        emailVerifiedAt: users.emailVerifiedAt,
        phoneVerifiedAt: users.phoneVerifiedAt,
      })
      .from(trainerProfiles)
      .leftJoin(users, eq(users.id, trainerProfiles.ownerUserId))
      .where(eq(trainerProfiles.slug, data.slug))
      .limit(1);
    if (!getPublishedTrainer(data.slug) && card?.status !== "published") {
      throw new AuthError("Тренер не найден.", "VALIDATION");
    }
    if (card?.ownerUserId === context.user.id) {
      throw new AuthError("Нельзя оставить отзыв о своём профиле.", "VALIDATION");
    }
    if (
      !trainerAccountReady({
        verified: card?.verified === true,
        emailVerifiedAt: card?.emailVerifiedAt ?? null,
        phoneVerifiedAt: card?.phoneVerifiedAt ?? null,
      })
    ) {
      const error = new AuthError("Отзыв можно оставить, когда аккаунт тренера подтверждён.", "FORBIDDEN");
      void writeLog({
        level: "warn",
        domain: "form",
        action: "form.review",
        outcome: "denied",
        message: error.message,
        actorUserId: context.user.id,
        target: data.slug,
      });
      throw error;
    }

    const inserted = await getDb()
      .insert(trainerReviews)
      .values({
        trainerSlug: data.slug,
        userId: context.user.id,
        authorName: authorName(context.user),
        rating: data.rating,
        body: data.text,
        status: "pending",
      })
      .onConflictDoNothing({ target: [trainerReviews.trainerSlug, trainerReviews.userId] })
      .returning({ id: trainerReviews.id });

    if (inserted.length === 0) {
      await discardReviewImages(context.user.id, data.images);
      throw new AuthError("Вы уже оставили отзыв об этом тренере.", "VALIDATION");
    }
    try {
      await claimReviewImages(context.user.id, inserted[0].id, "trainer", data.images);
    } catch (error) {
      await getDb().delete(trainerReviews).where(eq(trainerReviews.id, inserted[0].id));
      await discardReviewImages(context.user.id, data.images);
      throw error;
    }
    publishCabinet([context.user.id, card?.ownerUserId]);

    try {
      await notifyStaffAboutReview({
        authorName: authorName(context.user),
        authorEmail: context.user.email,
        trainerSlug: data.slug,
        rating: data.rating,
        body: data.text,
      });
    } catch (error) {
      void writeLog({
        level: "error",
        domain: "email",
        action: "email.review",
        outcome: "failure",
        message: "Не удалось отправить письмо о новом отзыве.",
        actorUserId: context.user.id,
        target: data.slug,
        error,
      });
    }

    void writeLog({
      level: "info",
      domain: "form",
      action: "form.review",
      outcome: "success",
      message: "Отзыв отправлен на модерацию.",
      actorUserId: context.user.id,
      subject: context.user.email,
      target: data.slug,
      context: { rating: data.rating, images: data.images.length },
    });
    return { ok: true as const };
  });

const decisionSchema = z
  .object({
    id: z.string().uuid(),
    status: z.enum(["published", "rejected"]),
    note: z.string().trim().max(500).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.status === "rejected" && (value.note?.replace(/<[^>]+>/g, "").trim().length ?? 0) < 5) {
      ctx.addIssue({ code: "custom", message: "Напишите комментарий для клиента, хотя бы 5 символов.", path: ["note"] });
    }
  });

export const setTrainerReviewStatusFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(decisionSchema)
  .handler(async ({ data, context }) => {
    if (!isStaff(context.user.roles)) {
      throw new AuthError("Недостаточно прав.", "FORBIDDEN");
    }
    const note = data.status === "rejected" ? data.note?.replace(/<[^>]+>/g, "").trim() ?? null : null;
    const db = getDb();
    const [existing] = await db
      .select({
        id: trainerReviews.id,
        userId: trainerReviews.userId,
        trainerSlug: trainerReviews.trainerSlug,
        authorName: trainerReviews.authorName,
        rating: trainerReviews.rating,
        body: trainerReviews.body,
      })
      .from(trainerReviews)
      .where(eq(trainerReviews.id, data.id))
      .limit(1);
    if (!existing) {
      throw new AuthError("Отзыв не найден.", "VALIDATION");
    }

    await db
      .update(trainerReviews)
      .set({ status: data.status, moderationNote: note })
      .where(eq(trainerReviews.id, existing.id));
    const [owner] = await db
      .select({
        ownerUserId: trainerProfiles.ownerUserId,
        firstName: trainerProfiles.firstName,
        lastName: trainerProfiles.lastName,
        fullName: trainerProfiles.fullName,
      })
      .from(trainerProfiles)
      .where(eq(trainerProfiles.slug, existing.trainerSlug))
      .limit(1);
    publishCabinet([existing.userId, owner?.ownerUserId]);

    const [author] = await db.select({ email: users.email }).from(users).where(eq(users.id, existing.userId)).limit(1);
    if (author?.email) {
      try {
        await notifyAuthorAboutReview({
          email: author.email,
          trainerSlug: existing.trainerSlug,
          status: data.status,
          note,
        });
      } catch (error) {
        void writeLog({
          level: "error",
          domain: "email",
          action: "email.review",
          outcome: "failure",
          message: "Не удалось отправить письмо о решении по отзыву.",
          actorUserId: context.user.id,
          target: existing.trainerSlug,
          error,
        });
      }
    }
    if (data.status === "published") {
      try {
        await notifyTrainerAboutPublishedReview({
          trainerSlug: existing.trainerSlug,
          authorName: existing.authorName,
          authorUserId: existing.userId,
          rating: existing.rating,
          body: existing.body,
        });
      } catch (error) {
        void writeLog({
          level: "error",
          domain: "email",
          action: "email.review",
          outcome: "failure",
          message: "Не удалось отправить тренеру письмо о новом отзыве.",
          actorUserId: context.user.id,
          target: existing.trainerSlug,
          error,
        });
      }
    }

    const trainerName = owner
      ? joinTrainerName(owner.firstName, owner.lastName) || owner.fullName || existing.trainerSlug
      : existing.trainerSlug;
    await recordReviewNotices({
      reviewId: existing.id,
      status: data.status,
      authorUserId: existing.userId,
      authorName: existing.authorName,
      trainerName,
      trainerSlug: existing.trainerSlug,
      ownerUserId: owner?.ownerUserId ?? null,
    });

    void writeLog({
      level: "info",
      domain: "admin",
      action: "admin.review",
      outcome: "success",
      message: data.status === "published" ? "Отзыв опубликован." : "Отзыв отклонён.",
      actorUserId: context.user.id,
      target: existing.trainerSlug,
      context: { status: data.status },
    });
    return { ok: true as const };
  });

const REVIEW_STATUS_LABEL = {
  pending: "На модерации",
  published: "Опубликован",
  rejected: "Отклонён",
} as const;

export type OwnTrainerReview = {
  id: string;
  author: string;
  avatarPath: string;
  trainerAvatar: string;
  date: string;
  rating: number;
  text: string;
  status: ReviewStatus;
  statusLabel: string;
  messages: PublicReviewMessage[];
  canReply: boolean;
};

export const listOwnTrainerReviewsFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    const db = getDb();
    const [profile] = await db
      .select({
        slug: trainerProfiles.slug,
        avatarPath: trainerProfiles.avatarPath,
        photos: trainerProfiles.photos,
      })
      .from(trainerProfiles)
      .where(eq(trainerProfiles.ownerUserId, context.user.id))
      .limit(1);
    if (!profile) return [] as OwnTrainerReview[];

    const trainerAvatar = profileFace(profile);
    const rows = await db
      .select({ review: trainerReviews, avatarPath: users.avatarPath })
      .from(trainerReviews)
      .leftJoin(users, eq(users.id, trainerReviews.userId))
      .where(eq(trainerReviews.trainerSlug, profile.slug))
      .orderBy(desc(trainerReviews.createdAt));

    return rows.map((row) => {
      const avatarPath = row.avatarPath ?? "";
      return {
        id: row.review.id,
        author: row.review.authorName,
        avatarPath,
        trainerAvatar,
        date: dateFormat.format(row.review.createdAt),
        rating: row.review.rating,
        text: row.review.body,
        status: row.review.status,
        statusLabel: REVIEW_STATUS_LABEL[row.review.status],
        messages: publicMessages(row.review, { author: avatarPath, trainer: trainerAvatar }),
        canReply: row.review.status === "published" && storedThread(row.review).at(-1)?.role !== "trainer",
      };
    });
  });

export const replyToTrainerReviewFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({
    id: z.string().uuid(),
    reply: z.string().trim().min(10, "Напишите хотя бы 10 символов").max(1000),
  }))
  .handler(async ({ data, context }) => {
    const db = getDb();
    const [profile] = await db
      .select({ slug: trainerProfiles.slug })
      .from(trainerProfiles)
      .where(eq(trainerProfiles.ownerUserId, context.user.id))
      .limit(1);
    const [review] = await db.select().from(trainerReviews).where(eq(trainerReviews.id, data.id)).limit(1);
    if (!review || review.status !== "published") {
      throw new AuthError("Ответить можно на опубликованный отзыв.", "VALIDATION");
    }
    const isOwner = Boolean(profile && review.trainerSlug === profile.slug);
    const isAuthor = review.userId === context.user.id;
    const thread = storedThread(review);
    const lastRole = thread.at(-1)?.role ?? "author";
    let role: TrainerReviewMessage["role"];
    if (isOwner && !isAuthor && lastRole !== "trainer") role = "trainer";
    else if (isAuthor && !isOwner && lastRole === "trainer") role = "author";
    else throw new AuthError("Сейчас ответить нельзя.", "FORBIDDEN");

    const now = new Date();
    const next: TrainerReviewMessage[] = [...thread, { role, body: data.reply, at: now.toISOString() }];
    await db.update(trainerReviews).set({
      messages: next,
      ...(role === "trainer" && !review.reply ? { reply: data.reply, repliedAt: now } : {}),
    }).where(eq(trainerReviews.id, review.id));
    try {
      await notifyReviewReply({
        role,
        trainerSlug: review.trainerSlug,
        authorUserId: review.userId,
        reply: data.reply,
      });
    } catch (error) {
      void writeLog({
        level: "error",
        domain: "email",
        action: "email.review",
        outcome: "failure",
        message: "Не удалось отправить письмо об ответе на отзыв.",
        actorUserId: context.user.id,
        target: review.trainerSlug,
        error,
      });
    }
    await recordReviewReplyNotice({
      reviewId: review.id,
      role,
      authorUserId: review.userId,
      authorName: review.authorName,
      trainerSlug: review.trainerSlug,
    });
    return { ok: true as const, message: "Ответ опубликован." };
  });
