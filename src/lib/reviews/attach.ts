import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { getDb } from "@/db";
import { reviewImages } from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { ATTACHMENT_TOO_MANY, MESSAGE_ATTACHMENT_MAX_COUNT } from "@/lib/messages/attachments";
import { removeReviewImage } from "@/lib/reviews/image-store";

export type ReviewImageKind = "club" | "trainer";

const MISSING = "Файл не найден. Прикрепите его ещё раз.";

export async function claimReviewImages(
  userId: string,
  reviewId: string,
  kind: ReviewImageKind,
  ids: string[],
) {
  if (ids.length === 0) return;
  if (ids.length > MESSAGE_ATTACHMENT_MAX_COUNT) throw new AuthError(ATTACHMENT_TOO_MANY, "VALIDATION");
  const unique = [...new Set(ids)];
  if (unique.length !== ids.length) throw new AuthError(MISSING, "VALIDATION");
  const rows = await getDb()
    .select({ id: reviewImages.id })
    .from(reviewImages)
    .where(and(inArray(reviewImages.id, unique), eq(reviewImages.userId, userId), isNull(reviewImages.reviewId)));
  if (rows.length !== unique.length) throw new AuthError(MISSING, "VALIDATION");
  await getDb()
    .update(reviewImages)
    .set({ reviewId, reviewKind: kind })
    .where(and(inArray(reviewImages.id, unique), eq(reviewImages.userId, userId), isNull(reviewImages.reviewId)));
}

export async function discardReviewImages(userId: string, ids: string[]) {
  if (ids.length === 0) return;
  const rows = await getDb()
    .select({ id: reviewImages.id, ext: reviewImages.ext })
    .from(reviewImages)
    .where(and(inArray(reviewImages.id, ids), eq(reviewImages.userId, userId), isNull(reviewImages.reviewId)));
  for (const row of rows) await removeReviewImage(row.id, row.ext);
  if (rows.length === 0) return;
  await getDb()
    .delete(reviewImages)
    .where(and(inArray(reviewImages.id, rows.map((row) => row.id)), isNull(reviewImages.reviewId)));
}

export async function reviewImagesByReview(kind: ReviewImageKind, reviewIds: string[]) {
  const grouped = new Map<string, { id: string }[]>();
  if (reviewIds.length === 0) return grouped;
  const rows = await getDb()
    .select({ id: reviewImages.id, reviewId: reviewImages.reviewId })
    .from(reviewImages)
    .where(and(eq(reviewImages.reviewKind, kind), inArray(reviewImages.reviewId, reviewIds)))
    .orderBy(asc(reviewImages.createdAt));
  for (const row of rows) {
    if (!row.reviewId) continue;
    const list = grouped.get(row.reviewId) ?? [];
    list.push({ id: row.id });
    grouped.set(row.reviewId, list);
  }
  return grouped;
}
