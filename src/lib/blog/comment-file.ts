import { eq } from "drizzle-orm";

import { getDb } from "@/db";
import { blogComments } from "@/db/schema";
import { readCommentImage, readCommentImagePreview } from "@/lib/blog/comment-image-store";
import { logCaught } from "@/lib/log/logger";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function missing() {
  return new Response("Не найдено.", {
    status: 404,
    headers: { "cache-control": "public, max-age=60", "content-type": "text/plain; charset=utf-8" },
  });
}

/** A published comment's photo. A hidden or removed comment answers 404. */
export async function sendCommentImage(id: string, preview: boolean): Promise<Response> {
  if (!UUID.test(id)) return missing();
  try {
    const [row] = await getDb()
      .select({ status: blogComments.status, ext: blogComments.imageExt })
      .from(blogComments)
      .where(eq(blogComments.id, id))
      .limit(1);
    if (!row || row.status !== "published" || !row.ext) return missing();
    const bytes = preview
      ? await readCommentImagePreview(id).catch(() => readCommentImage(id, row.ext!))
      : await readCommentImage(id, row.ext);
    const mime = preview ? "image/jpeg" : row.ext === "png" ? "image/png" : row.ext === "webp" ? "image/webp" : row.ext === "gif" ? "image/gif" : "image/jpeg";
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": mime,
        "content-length": String(bytes.length),
        "cache-control": "public, max-age=86400, immutable",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; style-src 'none'; sandbox",
      },
    });
  } catch (error) {
    logCaught("form", "form.blog.comment.image", error, { target: id });
    return missing();
  }
}
