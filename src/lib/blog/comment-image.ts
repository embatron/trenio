import { ATTACHMENT_BAD_TYPE, clientAttachmentIssue, sniffAttachment } from "@/lib/messages/attachments";

export const BLOG_COMMENT_IMAGE_TYPE = "Можно прикрепить фото (JPG, PNG, WEBP, GIF).";

/** One photo on a comment. The bytes still have to pass the message file check. */
export function commentImageIssue(file: { name: string; type: string; size: number }): string | null {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return BLOG_COMMENT_IMAGE_TYPE;
  const issue = clientAttachmentIssue(file, 0);
  if (!issue) return null;
  if (issue === ATTACHMENT_BAD_TYPE) return BLOG_COMMENT_IMAGE_TYPE;
  return issue;
}

export function sniffCommentImage(bytes: Uint8Array, fileName: string, declaredMime: string) {
  const sniffed = sniffAttachment(bytes, fileName, declaredMime);
  if (!sniffed.ok) {
    if (sniffed.message === ATTACHMENT_BAD_TYPE) return { ok: false as const, message: BLOG_COMMENT_IMAGE_TYPE };
    return sniffed;
  }
  if (sniffed.file.kind !== "image") return { ok: false as const, message: BLOG_COMMENT_IMAGE_TYPE };
  return sniffed;
}

export function commentImageSrc(id: string, preview = false) {
  return `/blog/media/comment/${id}${preview ? "?preview=1" : ""}`;
}
