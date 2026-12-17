import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";

import { requireAuthMiddleware } from "@/auth/middleware";
import { consumeRateLimit } from "@/auth/rate-limit";
import { getDb } from "@/db";
import { reviewImages } from "@/db/schema";
import { AuthError, isAuthError } from "@/lib/auth/errors";
import { logCaught } from "@/lib/log/logger";
import { sniffCommentImage } from "@/lib/blog/comment-image";
import {
  ATTACHMENT_BAD_TYPE,
  ATTACHMENT_UNREADABLE,
  decodeAttachmentDataUrl,
} from "@/lib/messages/attachments";
import { REVIEW_IMAGE_DATA_URL_MAX, REVIEW_IMAGE_MAX_BYTES, REVIEW_IMAGE_MAX_COUNT, REVIEW_IMAGE_TOO_BIG, REVIEW_IMAGE_TOO_MANY } from "@/lib/reviews/images";
import { imageDecodes } from "@/lib/messages/attachment-store";
import { removeReviewImage, writeReviewImage } from "@/lib/reviews/image-store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const uploadReviewImageFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      id: z.string().regex(UUID, "Файл не найден. Прикрепите его ещё раз."),
      fileName: z.string().trim().min(1).max(180),
      dataUrl: z.string().min(1, "Файл не прочитан.").max(REVIEW_IMAGE_DATA_URL_MAX, REVIEW_IMAGE_TOO_BIG),
    }),
  )
  .handler(async ({ data, context }) => {
    const [existing] = await getDb()
      .select({ id: reviewImages.id, userId: reviewImages.userId, reviewId: reviewImages.reviewId })
      .from(reviewImages)
      .where(eq(reviewImages.id, data.id))
      .limit(1);
    if (existing) {
      if (existing.userId !== context.user.id || existing.reviewId) {
        throw new AuthError("Файл не найден. Прикрепите его ещё раз.", "VALIDATION");
      }
      return { id: existing.id };
    }
    const open = await getDb()
      .select({ id: reviewImages.id })
      .from(reviewImages)
      .where(and(eq(reviewImages.userId, context.user.id), isNull(reviewImages.reviewId)));
    if (open.length >= REVIEW_IMAGE_MAX_COUNT) throw new AuthError(REVIEW_IMAGE_TOO_MANY, "VALIDATION");
    const decoded = decodeAttachmentDataUrl(data.dataUrl);
    if (!decoded) throw new AuthError(ATTACHMENT_UNREADABLE, "VALIDATION");
    if (decoded.bytes.length > REVIEW_IMAGE_MAX_BYTES) throw new AuthError(REVIEW_IMAGE_TOO_BIG, "VALIDATION");
    const sniffed = sniffCommentImage(decoded.bytes, data.fileName, decoded.mime);
    if (!sniffed.ok) throw new AuthError(sniffed.message, "VALIDATION");
    if (!(await imageDecodes(decoded.bytes))) throw new AuthError(ATTACHMENT_BAD_TYPE, "VALIDATION");
    const minute = await consumeRateLimit(`review:file:${context.user.id}`, 60_000, 30);
    if (!minute.ok) throw new AuthError(`Слишком много файлов. Подождите ${minute.retryAfterSec} с.`, "RATE_LIMITED");
    let byteSize = 0;
    try {
      byteSize = await writeReviewImage(data.id, sniffed.file.ext, decoded.bytes);
    } catch (error) {
      await removeReviewImage(data.id, sniffed.file.ext);
      if (isAuthError(error)) throw error;
      logCaught("form", "form.review.image", error, { actorUserId: context.user.id });
      throw new AuthError(ATTACHMENT_BAD_TYPE, "VALIDATION");
    }
    try {
      await getDb().insert(reviewImages).values({
        id: data.id,
        userId: context.user.id,
        ext: sniffed.file.ext,
        byteSize,
      });
    } catch (error) {
      await removeReviewImage(data.id, sniffed.file.ext);
      logCaught("form", "form.review.image", error, { actorUserId: context.user.id });
      throw new AuthError("Файл не найден. Прикрепите его ещё раз.", "VALIDATION");
    }
    return { id: data.id };
  });
