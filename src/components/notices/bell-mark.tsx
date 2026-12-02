import { MESSAGE_ENVELOPE } from "@/components/messages/direct-mark";

import { noticeKindLabel, type NoticeKind } from "@/lib/notices/logic";

/** Outline bell. The header notice mark. */
export const NOTICE_BELL = "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9";
export const NOTICE_BELL_CLAPPER = "M13.73 21a2 2 0 0 1-3.46 0";

/** The cabinet blog page. An article mention and a publish decision. */
export const NOTICE_ARTICLE =
  "M6 3h8l5 5v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M8 13h8M8 17h5";

/** The cabinet review bubble, used here for a comment. */
export const NOTICE_COMMENT = "M5 6h14v9H8l-3 3V6z";

/** The catalog rating star. A review. */
export const NOTICE_REVIEW =
  "M12 2l2.9 6.9 7.4.6-5.6 4.9 1.7 7.2L12 18.8 5.6 22.6l1.7-7.2L1.7 9.5l7.4-.6L12 2z";

/** The cabinet profile. A card status. */
export const NOTICE_CARD = "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0";

/** The same thumb as «Мои лайкосы». */
export const NOTICE_LIKE =
  "M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z";

const KIND_PATH: Record<NoticeKind, string> = {
  message: MESSAGE_ENVELOPE,
  blog_mention: NOTICE_ARTICLE,
  blog_decision: NOTICE_ARTICLE,
  comment_mention: NOTICE_COMMENT,
  blog_comment: NOTICE_COMMENT,
  review: NOTICE_REVIEW,
  card: NOTICE_CARD,
  like: NOTICE_LIKE,
};

export function NoticeTypeIcon({ kind }: { kind: NoticeKind }) {
  const label = noticeKindLabel(kind);
  return (
    <span className="notice-row__icon" title={label}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={KIND_PATH[kind]} />
      </svg>
      <span className="notice-row__kind">{label}</span>
    </span>
  );
}

export function NoticeBellIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={NOTICE_BELL} />
      <path d={NOTICE_BELL_CLAPPER} />
    </svg>
  );
}
