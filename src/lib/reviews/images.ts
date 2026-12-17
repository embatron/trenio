import { ATTACHMENT_BAD_TYPE, clientAttachmentIssue } from "@/lib/messages/attachments";

export const REVIEW_IMAGE_MAX_COUNT = 4;
export const REVIEW_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
/** A 2 MB file as a base64 data URL, including the `data:` prefix. */
export const REVIEW_IMAGE_DATA_URL_MAX = 2_900_000;
export const REVIEW_IMAGE_TYPE = "Можно прикрепить фото (JPG, PNG, WEBP, GIF).";
export const REVIEW_IMAGE_TOO_MANY = "Можно прикрепить не больше 4 фото.";
export const REVIEW_IMAGE_TOO_BIG = "Фото больше 2 МБ.";

/** The dialog file check, limited to photos. PDF and any other file are refused. */
export function reviewImageIssue(
  file: { name: string; type: string; size: number },
  already: number,
): string | null {
  if (already >= REVIEW_IMAGE_MAX_COUNT) return REVIEW_IMAGE_TOO_MANY;
  if (file.size > REVIEW_IMAGE_MAX_BYTES) return REVIEW_IMAGE_TOO_BIG;
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return REVIEW_IMAGE_TYPE;
  const issue = clientAttachmentIssue(file, already);
  if (!issue) return null;
  if (issue === ATTACHMENT_BAD_TYPE) return REVIEW_IMAGE_TYPE;
  return issue;
}

export function reviewImageSrc(id: string, preview = false) {
  return `/reviews/media/${id}${preview ? "?preview=1" : ""}`;
}
