import { eq } from "drizzle-orm";

import { findValidSession } from "@/auth/service";
import { readSessionToken } from "@/auth/session";
import { getDb } from "@/db";
import { clubReviews, reviewImages, trainerReviews } from "@/db/schema";
import { isStaff } from "@/lib/auth/roles";
import { logCaught } from "@/lib/log/logger";
import { readReviewImage, readReviewImagePreview } from "@/lib/reviews/image-store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function missing() {
  return new Response("Не найдено.", {
    status: 404,
    headers: { "cache-control": "public, max-age=60", "content-type": "text/plain; charset=utf-8" },
  });
}

function mimeOf(ext: string, preview: boolean) {
  if (preview) return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  return "image/jpeg";
}

/** A published review photo is public. Staff can also open a photo that is still on moderation. */
export async function sendReviewImage(id: string, preview: boolean): Promise<Response> {
  if (!UUID.test(id)) return missing();
  try {
    const [image] = await getDb()
      .select({
        reviewId: reviewImages.reviewId,
        reviewKind: reviewImages.reviewKind,
        ext: reviewImages.ext,
      })
      .from(reviewImages)
      .where(eq(reviewImages.id, id))
      .limit(1);
    if (!image?.reviewId || (image.reviewKind !== "club" && image.reviewKind !== "trainer")) return missing();
    const [review] =
      image.reviewKind === "club"
        ? await getDb()
            .select({ status: clubReviews.status })
            .from(clubReviews)
            .where(eq(clubReviews.id, image.reviewId))
            .limit(1)
        : await getDb()
            .select({ status: trainerReviews.status })
            .from(trainerReviews)
            .where(eq(trainerReviews.id, image.reviewId))
            .limit(1);
    if (!review) return missing();
    let cache = "public, max-age=86400, immutable";
    if (review.status !== "published") {
      const token = readSessionToken();
      const user = token ? await findValidSession(token) : null;
      if (!user || !isStaff(user.roles)) return missing();
      cache = "private, no-store";
    }
    const bytes = preview
      ? await readReviewImagePreview(id).catch(() => readReviewImage(id, image.ext))
      : await readReviewImage(id, image.ext);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": mimeOf(image.ext, preview),
        "content-length": String(bytes.length),
        "cache-control": cache,
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; style-src 'none'; sandbox",
      },
    });
  } catch (error) {
    logCaught("form", "form.review.image", error, { target: id });
    return missing();
  }
}
