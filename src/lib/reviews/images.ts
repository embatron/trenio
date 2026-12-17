import { ATTACHMENT_BAD_TYPE, clientAttachmentIssue } from "@/lib/messages/attachments";

export const REVIEW_IMAGE_TYPE = "Можно прикрепить фото (JPG, PNG, WEBP, GIF).";

/** The dialog file check, limited to photos. PDF and any other file are refused. */
export function reviewImageIssue(
  file: { name: string; type: string; size: number },
  already: number,
): string | null {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return REVIEW_IMAGE_TYPE;
  const issue = clientAttachmentIssue(file, already);
  if (!issue) return null;
  if (issue === ATTACHMENT_BAD_TYPE) return REVIEW_IMAGE_TYPE;
  return issue;
}

export function reviewImageSrc(id: string, preview = false) {
  return `/reviews/media/${id}${preview ? "?preview=1" : ""}`;
}
