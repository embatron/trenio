import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { PresenceDot } from "@/components/messages/presence-dot";
import { ReceiptMarks } from "@/components/messages/receipt-marks";
import { UnreadBadge } from "@/components/messages/unread-badge";
import { TrainerName } from "@/components/trainer-name";
import { UserAvatar } from "@/components/user-avatar";
import type { ConversationListItem } from "@/lib/messages/schemas";

function whenLabel(iso: string) {
  const date = new Date(iso);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" }).format(date);
  return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" }).format(date);
}

export function ConversationList({
  view,
  items,
  activeId,
  loading,
  error,
  hasMore,
  loadingMore,
  onMore,
  onOpen,
  query = "",
  onQuery,
  placeholder = "Имя или текст",
  empty = null,
}: {
  view: "own" | "inbox" | "staff";
  items: ConversationListItem[];
  activeId: string | null;
  loading: boolean;
  error: string | null;
  hasMore: boolean;
  loadingMore: boolean;
  onMore: () => void;
  onOpen?: (id: string) => void;
  query?: string;
  onQuery?: (value: string) => void;
  placeholder?: string;
  /** Replaces the empty sentence when this inbox has no dialogs at all. */
  empty?: ReactNode;
}) {
  const searching = query.trim().length >= 2;
  return (
    <div className="direct-list">
      {onQuery ? (
        <label className="direct-search">
          <span className="direct-search__label">Поиск</span>
          <span className="direct-search__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4 4" />
            </svg>
          </span>
          <input
            type="search"
            value={query}
            placeholder={placeholder}
            enterKeyHint="search"
            onChange={(event) => onQuery(event.target.value)}
          />
        </label>
      ) : null}
      {loading ? (
        <ul aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            <li key={index}>
              <div className="direct-list__row">
                <span className="presence-face"><span className="user-avatar trenio-shimmer" style={{ width: 44, height: 44 }} /></span>
                <span className="direct-list__text">
                  <strong><span className="skeleton-line trenio-shimmer" /></strong>
                  <em><span className="skeleton-line skeleton-line--short trenio-shimmer" /></em>
                </span>
                <span className="direct-list__meta"><span className="skeleton-line skeleton-line--short trenio-shimmer" /></span>
              </div>
            </li>
          ))}
        </ul>
      ) : error ? (
        <p className="direct-empty">{error}</p>
      ) : items.length === 0 ? (
        searching || !empty ? (
          <p className="direct-empty">{searching ? "Ничего не найдено" : view === "own" ? "Сообщений пока нет — напишите тренеру с его карточки" : view === "staff" ? "Переписок пока нет" : "Сообщений пока нет"}</p>
        ) : empty
      ) : (
        <ul>
          {items.map((item) => {
            const className = item.id === activeId ? "is-active" : undefined;
            const body = (
              <>
                <span className="presence-face">
                  <UserAvatar name={item.counterpart.name} src={item.counterpart.avatarPath || null} size={44} />
                  <PresenceDot presence={item.counterpart.presence ?? "offline"} />
                </span>
                <span className="direct-list__text">
                  <strong>
                    <TrainerName firstName={item.counterpart.firstName} lastName={item.counterpart.lastName} empty={item.counterpart.name} />
                    {item.aside ? <span className="direct-list__aside"> · {item.aside}</span> : null}
                  </strong>
                  <em>{item.preview || "Нет сообщений"}</em>
                </span>
                <span className="direct-list__meta">
                  <span className="direct-list__when">
                    {item.receipt ? <ReceiptMarks receipt={item.receipt} /> : null}
                    <time dateTime={item.activityAt}>{whenLabel(item.activityAt)}</time>
                  </span>
                  <UnreadBadge count={item.unread} />
                </span>
              </>
            );
            return (
              <li key={item.id}>
                {onOpen ? (
                  <button
                    type="button"
                    className={`direct-list__row${className ? ` ${className}` : ""}`}
                    aria-current={item.id === activeId ? "page" : undefined}
                    onClick={() => onOpen(item.id)}
                  >
                    {body}
                  </button>
                ) : view === "own" ? (
                  <Link
                    className={className}
                    to="/account/messages/$conversationId"
                    params={{ conversationId: item.id }}
                    aria-current={item.id === activeId ? "page" : undefined}
                  >
                    {body}
                  </Link>
                ) : (
                  <Link
                    className={className}
                    to="/me/messages/$conversationId"
                    params={{ conversationId: item.id }}
                    aria-current={item.id === activeId ? "page" : undefined}
                  >
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {hasMore ? (
        <button type="button" className="direct-more" onClick={onMore} disabled={loadingMore}>
          {loadingMore ? "Загрузка…" : "Более ранние"}
        </button>
      ) : null}
    </div>
  );
}
