import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { ReceiptMarks } from "@/components/messages/receipt-marks";
import { ReviewHtml } from "@/components/review-html";
import { ClubLinkCard } from "@/components/messages/club-link-card";
import { SessionCard } from "@/components/messages/session-card";
import { passPriceParts, readGroupCard, readPassCard, type GroupCard, type PassCard } from "@/lib/messages/pass-card";
import { reviewPlainText } from "@/lib/catalog/review-html";
import type { MessageDto } from "@/lib/messages/schemas";

function MessageBody({ html }: { html: string }) {
  const pass = readPassCard(html);
  const group = pass ? null : readGroupCard(html);
  const rest = pass || group ? html.replace(/<pre>[\s\S]*?<\/pre>/i, "").trim() : html;
  if (!pass && !group && !rest) return null;
  return (
    <>
      {pass ? <PassPlaque card={pass} /> : null}
      {group ? <GroupPlaque card={group} /> : null}
      {rest && reviewPlainText(rest) ? <ReviewHtml className="direct-bubble__text" html={rest} /> : null}
    </>
  );
}

function timeLabel(iso: string) {
  return new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

const LINE_ICON = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: "var(--icon-stroke)",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function ReplyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path d="M9 14 4 9l5-5" style={LINE_ICON} />
      <path d="M4 9h11a4 4 0 0 1 4 4v6" style={LINE_ICON} />
    </svg>
  );
}

const EDIT_ICON = "M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z";
const THUMB_PATHS = [
  "M7 10v12",
  "M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z",
];

function ThumbMark({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={THUMB_PATHS[0]} style={on ? { ...LINE_ICON, opacity: 0 } : LINE_ICON} />
      <path
        d={THUMB_PATHS[1]}
        style={on ? { fill: "currentColor", stroke: "none" } : LINE_ICON}
      />
    </svg>
  );
}

function LineIcon({ paths }: { paths: string[] }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      {paths.map((d) => (
        <path key={d} d={d} style={LINE_ICON} />
      ))}
    </svg>
  );
}

export function messageImageFrames(message: {
  attachments?: { id: string; name: string; kind: string }[];
  localFiles?: { url: string; name: string; kind: string }[];
}) {
  if (message.attachments?.length) {
    return message.attachments
      .filter((file) => file.kind === "image")
      .map((file) => ({ src: `/messages/files/${file.id}`, name: file.name }));
  }
  if (message.localFiles?.length) {
    return message.localFiles
      .filter((file) => file.kind === "image")
      .map((file) => ({ src: file.url, name: file.name }));
  }
  return [];
}

function cyclePhoto(index: number, delta: number, length: number) {
  if (length < 2) return index;
  return (index + delta + length) % length;
}

function GroupPlaque({ card }: { card: GroupCard }) {
  return (
    <div className="direct-pass">
      {card.title ? <b>{card.title}</b> : null}
      {card.days ? <strong>{card.days}</strong> : null}
      {card.time ? <p>{card.time}</p> : null}
    </div>
  );
}

export function PassPlaque({ card }: { card: PassCard }) {
  const { text, previous } = passPriceParts(card);
  return (
    <div className={card.featured ? "direct-pass pass-feature" : "direct-pass"}>
      {card.featured ? <span className="pass-feature__mark" aria-hidden="true" /> : null}
      {card.price ? (
        <p className="direct-pass__price">
          <b>{card.price} BYN</b>
          {previous ? <s>{previous} BYN</s> : null}
        </p>
      ) : null}
      {card.period ? <strong>{card.period}</strong> : null}
      {text ? <p>{text}</p> : null}
    </div>
  );
}

function ImageLightbox({
  images,
  index,
  onIndex,
  onClose,
}: {
  images: { src: string; name: string }[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const [turn, setTurn] = useState(0);
  const dragRef = useRef(0);
  const frame = images[index];
  const sideways = turn % 180 !== 0;
  useEffect(() => setTurn(0), [index]);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") onIndex(cyclePhoto(index, 1, images.length));
      if (event.key === "ArrowLeft") onIndex(cyclePhoto(index, -1, images.length));
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [images.length, index, onClose, onIndex]);
  if (!frame) return null;

  return createPortal(
    <div className="direct-lightbox" role="dialog" aria-modal="true" aria-label={frame.name} onClick={onClose}>
      <div className="direct-lightbox__bar" onClick={(event) => event.stopPropagation()}>
        <button type="button" onClick={() => setTurn((value) => (value + 270) % 360)} aria-label="Повернуть влево">
          <LineIcon paths={["M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5"]} />
        </button>
        <button type="button" onClick={() => setTurn((value) => (value + 90) % 360)} aria-label="Повернуть вправо">
          <LineIcon paths={["M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8", "M21 3v5h-5"]} />
        </button>
        <button type="button" className="direct-lightbox__close" onClick={onClose} aria-label="Закрыть">
          <LineIcon paths={["M6 6l12 12", "M18 6L6 18"]} />
        </button>
      </div>
      {images.length > 1 ? (
        <button type="button" className="direct-lightbox__nav direct-lightbox__nav--prev" aria-label="Предыдущее фото" onClick={(event) => { event.stopPropagation(); onIndex(cyclePhoto(index, -1, images.length)); }}>
          <LineIcon paths={["M14 6l-6 6 6 6"]} />
        </button>
      ) : null}
      <img
        src={frame.src}
        alt={frame.name}
        className={sideways ? "is-sideways" : undefined}
        style={{ transform: `rotate(${turn}deg)` }}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => { dragRef.current = event.clientX; }}
        onPointerUp={(event) => {
          const delta = event.clientX - dragRef.current;
          if (delta > 48) onIndex(cyclePhoto(index, -1, images.length));
          if (delta < -48) onIndex(cyclePhoto(index, 1, images.length));
        }}
      />
      {images.length > 1 ? (
        <button type="button" className="direct-lightbox__nav direct-lightbox__nav--next" aria-label="Следующее фото" onClick={(event) => { event.stopPropagation(); onIndex(cyclePhoto(index, 1, images.length)); }}>
          <LineIcon paths={["M10 6l6 6-6 6"]} />
        </button>
      ) : null}
    </div>,
    document.body,
  );
}

export function MessageBubble({
  message,
  pending,
  onRetry,
  onQuote,
  onEdit,
  onLike,
  onFocusQuote,
  quoted,
  likeFlash = false,
  gallery,
  onSessionConfirm,
  onSessionDecline,
  onSessionCounter,
  onSessionCancel,
  onClubLinkConfirm,
  onClubLinkDecline,
}: {
  message: MessageDto & {
    status?: "sending" | "failed";
    pendingNames?: string[];
    localFiles?: { url: string; name: string; kind: "image" | "file" }[];
  };
  pending?: boolean;
  onRetry?: (message: MessageDto) => void;
  onQuote?: () => void;
  onEdit?: () => void;
  onLike?: () => void;
  onFocusQuote?: (id: number) => void;
  /** This message is quoted by another one in the thread. */
  quoted?: boolean;
  /** The mark just turned on. One quiet blink, then the class goes away. */
  likeFlash?: boolean;
  /** Photos of the open dialog, in message order. Arrows page this list in a loop. */
  gallery?: { src: string; name: string }[];
  onSessionConfirm?: (start: string, note?: string) => Promise<void>;
  onSessionDecline?: (start: string, note?: string) => Promise<void>;
  onSessionCounter?: (start: string, slots: string[]) => Promise<void>;
  onSessionCancel?: (note?: string) => Promise<void>;
  onClubLinkConfirm?: () => Promise<void>;
  onClubLinkDecline?: () => Promise<void>;
}) {
  const [zoom, setZoom] = useState<number | null>(null);
  const pictures = gallery ?? messageImageFrames(message);
  const mine = message.mine;
  const failed = message.status === "failed";
  const sending = message.status === "sending" || pending;

  const receipt = !mine || message.deleted || failed || sending ? null : message.receipt;
  const awaiting = !message.deleted && (
    message.session?.status === "open"
    || message.clubLink?.status === "open"
  );
  const [settling, setSettling] = useState(false);
  const wasAwaiting = useRef(awaiting);
  useEffect(() => {
    if (wasAwaiting.current && !awaiting) {
      setSettling(true);
      wasAwaiting.current = false;
      const timer = window.setTimeout(() => setSettling(false), 700);
      return () => window.clearTimeout(timer);
    }
    wasAwaiting.current = awaiting;
    if (awaiting) setSettling(false);
  }, [awaiting]);

  const replyButton = onQuote ? (
    <button type="button" className="direct-bubble__reply" onClick={onQuote} aria-label="Ответить">
      <ReplyIcon />
    </button>
  ) : null;

  return (
    <div className={`direct-row${mine ? " is-mine" : ""}`}>
      {mine ? replyButton : null}
      <div
        className={`direct-bubble is-${message.side}${mine ? " is-mine" : ""}${message.deleted ? " is-deleted" : ""}${quoted ? " is-quoted" : ""}${awaiting ? " is-awaiting" : settling ? " is-settling" : ""}`}
        onClick={(event) => {
          const spoiler = (event.target as HTMLElement).closest?.(".tg-spoiler");
          if (spoiler) spoiler.classList.toggle("is-open");
        }}
      >
        {!message.deleted && message.about ? (
          <a className="direct-about" href={`/trainers/${message.about.slug}`} target="_blank" rel="noopener noreferrer">
            {message.about.photo ? <img src={message.about.photo} alt="" /> : <span aria-hidden="true">{message.about.name.slice(0, 1)}</span>}
            <span>
              <small>С карточки клуба</small>
              <strong>{message.about.name}</strong>
              {message.about.detail ? <em>{message.about.detail}</em> : null}
            </span>
          </a>
        ) : null}
        {!message.deleted && message.replyTo ? (
          <button type="button" className="direct-quote" onClick={() => onFocusQuote?.(message.replyTo!.id)} aria-label="Перейти к сообщению">
            <span>{message.replyTo.preview}</span>
          </button>
        ) : null}
        {message.deleted ? <p>Сообщение удалено</p> : message.session ? (
          <SessionCard
            session={message.session}
            onConfirm={message.session.yours ? onSessionConfirm : undefined}
            onDecline={message.session.yours ? onSessionDecline : undefined}
            onCounter={message.session.yours ? onSessionCounter : undefined}
            onCancel={message.session.status === "confirmed" ? onSessionCancel : undefined}
          />
        ) : message.clubLink ? (
          <ClubLinkCard
            link={message.clubLink}
            onConfirm={message.clubLink.yours ? onClubLinkConfirm : undefined}
            onDecline={message.clubLink.yours ? onClubLinkDecline : undefined}
          />
        ) : (
          <MessageBody html={message.body} />
        )}
        {!message.deleted && message.attachments?.length ? (
          <div className="direct-files">
            {message.attachments.map((file) => file.kind === "image" ? (
              <button
                key={file.id}
                type="button"
                className="direct-preview"
                aria-label={`Открыть ${file.name}`}
                onClick={() => setZoom(pictures.findIndex((picture) => picture.src === `/messages/files/${file.id}`))}
              >
                <img src={`/messages/files/${file.id}?preview=1`} alt="" />
              </button>
            ) : (
              <a key={file.id} className="direct-file" href={`/messages/files/${file.id}`}>{file.name}</a>
            ))}
          </div>
        ) : null}
        {!message.deleted && !message.attachments?.length && message.localFiles?.length ? (
          <div className="direct-files">
            {message.localFiles.map((file) => file.kind === "image" ? (
              <button
                key={file.url}
                type="button"
                className="direct-preview"
                aria-label={`Открыть ${file.name}`}
                onClick={() => setZoom(pictures.findIndex((picture) => picture.src === file.url))}
              >
                <img src={file.url} alt="" />
              </button>
            ) : (
              <span key={file.url} className="direct-file">{file.name}</span>
            ))}
          </div>
        ) : null}
        {!message.deleted && !message.attachments?.length && !message.localFiles?.length && message.pendingNames?.length ? (
          <div className="direct-files">
            {message.pendingNames.map((name) => <span key={name} className="direct-file">{name}</span>)}
          </div>
        ) : null}
        <div className="direct-bubble__meta">
          {!message.deleted && onEdit ? (
            <button type="button" className="direct-bubble__edit" onClick={onEdit} aria-label="Изменить">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d={EDIT_ICON} style={LINE_ICON} />
              </svg>
            </button>
          ) : null}
          <time dateTime={message.createdAt}>{timeLabel(message.createdAt)}</time>
          {message.editedAt ? <span className="direct-bubble__state">изменено</span> : null}
          {sending ? <span className="direct-bubble__state">Отправка…</span> : null}
          {receipt ? <ReceiptMarks receipt={receipt} /> : null}
          {onLike ? (
            <button
              type="button"
              className={`direct-bubble__like${message.liked ? " is-on" : ""}${message.liked && likeFlash ? " is-pop" : ""}`}
              aria-pressed={message.liked}
              aria-label={message.liked ? "Убрать отметку" : "Отметить"}
              onClick={onLike}
            >
              <ThumbMark on={message.liked} />
            </button>
          ) : message.peerLiked ? (
            <span className={`direct-bubble__like is-on is-seen${likeFlash ? " is-pop" : ""}`} aria-label="Отмечено">
              <ThumbMark on />
            </span>
          ) : null}
        </div>
        {failed ? (
          <button type="button" className="direct-bubble__retry" onClick={() => onRetry?.(message)}>
            Не отправилось. Повторить
          </button>
        ) : null}
      </div>
      {mine ? null : replyButton}
      {zoom != null && pictures[zoom] ? (
        <ImageLightbox images={pictures} index={zoom} onIndex={setZoom} onClose={() => setZoom(null)} />
      ) : null}
    </div>
  );
}
