import { CLUB_STATUS_LABEL, clubCabinetStatus, type ClubRecord } from "@/lib/clubs/model";

const STATUS_PATH: Record<ClubRecord["status"] | "pending" | "deleted", string> = {
  published: "M20 6 9 17l-5-5",
  draft: "M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z",
  hidden: "M3 3l18 18M10.6 10.6A3 3 0 0 0 12 15a3 3 0 0 0 2.4-4.4M9.9 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18.5 18.5 0 0 1-3.2 4.4M6.1 6.1C3.8 7.8 2 12 2 12s3.5 7 10 7a10.4 10.4 0 0 0 4.2-.9",
  archived: "M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z",
  declined: "M6 6l12 12M18 6 6 18",
  pending: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  deleted: "M6 6l12 12M18 6 6 18",
};

export type CabinetStatusTone = keyof typeof STATUS_PATH;

const BLOG_STATUS_LABEL: Record<string, string> = {
  draft: "Черновик",
  pending: "На модерации",
  published: "Опубликовано",
  rejected: "Не прошла",
  hidden: "Скрыта",
};

const REVIEW_STATUS_TONE: Record<string, CabinetStatusTone> = {
  pending: "pending",
  published: "published",
  rejected: "declined",
};

const ACCOUNT_STATUS_TONE: Record<string, CabinetStatusTone> = {
  pending_verification: "pending",
  active: "published",
  suspended: "declined",
  deleted: "deleted",
};

const REPORT_STATUS_TONE: Record<string, CabinetStatusTone> = {
  new: "pending",
  reviewed: "published",
  dismissed: "declined",
};

function statusTone(status: string): CabinetStatusTone {
  if (status === "rejected") return "declined";
  if (status in STATUS_PATH) return status as CabinetStatusTone;
  return "draft";
}

/** Status as a mark. The words stay in the tooltip and in the accessible name. */
export function CabinetStatusMark({
  tone,
  label,
}: {
  tone: CabinetStatusTone | string;
  label: string;
}) {
  const resolved = statusTone(tone);
  const path = STATUS_PATH[resolved] ?? STATUS_PATH.draft;
  return (
    <span className={`cabinet-status-mark cabinet-status-mark--${resolved} cabinet-tip`} tabIndex={0} aria-label={label}>
      <span className="cabinet-status-mark__disc">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={path} />
        </svg>
      </span>
      <span className="cabinet-tip__text" role="tooltip">{label}</span>
    </span>
  );
}

const TRAINER_STATUS_LABEL: Record<string, string> = {
  draft: "Не опубликована",
  published: "Опубликована",
  hidden: "Скрыта",
  archived: "Снята с публикации",
  declined: "Не опубликована",
  pending: "Ждём ответа тренера",
  deleted: "Удалена",
};

const TRAINER_STATUS_PATH: Record<string, string> = {
  ...STATUS_PATH,
  deleted: STATUS_PATH.declined,
};

/** Status as a mark. The words stay in the tooltip and in the accessible name. */
export function ClubStatusMark({
  status,
  label,
}: {
  status: ClubRecord["status"] | "pending" | string;
  label?: string;
}) {
  const pending = status === "pending";
  const tone = pending ? "pending" : clubCabinetStatus(status as ClubRecord["status"]);
  const text = label ?? (pending || tone === "pending" ? "Ждём вашего ответа" : (CLUB_STATUS_LABEL[tone] ?? "Черновик"));
  return <CabinetStatusMark tone={pending ? "pending" : tone} label={text} />;
}

/** Trainer page status as a mark. The words stay in the tooltip. */
export function TrainerStatusMark({ status, label }: { status: string; label?: string }) {
  const tone = TRAINER_STATUS_PATH[status] ? status : "draft";
  const text = label ?? TRAINER_STATUS_LABEL[tone] ?? "Не опубликована";
  return <CabinetStatusMark tone={tone} label={text} />;
}

/** Blog article status as a mark. The words stay in the tooltip. */
export function BlogStatusMark({ status, label }: { status: string; label?: string }) {
  const text = label ?? BLOG_STATUS_LABEL[status] ?? "Черновик";
  return <CabinetStatusMark tone={statusTone(status)} label={text} />;
}

/** Review moderation status as a mark. */
export function ReviewStatusMark({ status, label }: { status: string; label: string }) {
  return <CabinetStatusMark tone={REVIEW_STATUS_TONE[status] ?? "pending"} label={label} />;
}

/** Account status as a mark. */
export function AccountStatusMark({ status, label }: { status: string; label: string }) {
  return <CabinetStatusMark tone={ACCOUNT_STATUS_TONE[status] ?? "pending"} label={label} />;
}

/** Report queue status as a mark. */
export function ReportStatusMark({ status, label }: { status: string; label: string }) {
  return <CabinetStatusMark tone={REPORT_STATUS_TONE[status] ?? "pending"} label={label} />;
}

/** Login session as a mark. Open is the published tone, closed is hidden. */
export function SessionStatusMark({ active }: { active: boolean }) {
  return (
    <CabinetStatusMark
      tone={active ? "published" : "hidden"}
      label={active ? "Сессия открыта" : "Сессия закрыта"}
    />
  );
}
