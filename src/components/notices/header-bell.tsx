import { useRouteContext, useRouter, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { useCabinetLive } from "@/components/cabinet-live";
import { NoticeBellIcon, NoticeTypeIcon } from "@/components/notices/bell-mark";
import { useMessaging } from "@/components/messages/messages-live";
import { listNoticesFn, markNoticeReadFn } from "@/lib/notices/functions";
import type { NoticeCursor, NoticeItem } from "@/lib/notices/service";

function NoticeSkeletonRows({ count }: { count: number }) {
  return (
    <div className="notice-skeletons" role="status">
      <span className="trenio-shimmer__label">Загрузка оповещений</span>
      <ul className="notice-list" aria-hidden="true">
        {Array.from({ length: count }, (_, index) => (
          <li key={index} className="notice-skeleton">
            <span className="notice-skeleton__mark trenio-shimmer" />
            <span className="notice-skeleton__copy">
              <span className="skeleton-line trenio-shimmer" />
              <span className="skeleton-line skeleton-line--short trenio-shimmer" />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function noticeWhen(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("ru", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Minsk",
  }).format(date);
}

export function HeaderBell() {
  const { user } = useRouteContext({ from: "__root__" });
  const messaging = useMessaging();
  const live = useCabinetLive();
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const listFn = useServerFn(listNoticesFn);
  const readFn = useServerFn(markNoticeReadFn);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const nextRef = useRef<NoticeCursor | null>(null);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NoticeItem[]>([]);
  const [next, setNext] = useState<NoticeCursor | null>(null);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  nextRef.current = next;

  const load = useCallback(
    async (cursor?: NoticeCursor | null) => {
      if (busy.current) return;
      busy.current = true;
      setLoading(true);
      try {
        const page = await listFn({ data: cursor ? { at: cursor.at, id: cursor.id } : {} });
        setUnread(page.unread);
        setNext(page.next);
        setItems((current) => {
          if (!cursor) return page.items;
          const seen = new Set(current.map((item) => item.id));
          return [...current, ...page.items.filter((item) => !seen.has(item.id))];
        });
      } catch {
        if (!cursor) {
          setItems([]);
          setNext(null);
          setUnread(0);
        }
      } finally {
        busy.current = false;
        setLoading(false);
      }
    },
    [listFn],
  );

  useEffect(() => {
    if (!user) return;
    void load();
  }, [user, load, messaging.total, live?.trainerLikes]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    void load();
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || !rootRef.current?.contains(target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    // The opening press has already happened. A listener attached in this
    // same turn would treat that press as an outside click and close the panel.
    const id = window.setTimeout(() => {
      document.addEventListener("pointerdown", onPointer);
    }, 0);
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, load]);

  useEffect(() => {
    if (!open || loading || !next) return;
    const node = scrollerRef.current;
    if (!node) return;
    if (node.scrollHeight - node.scrollTop - node.clientHeight < 48) void load(next);
  }, [open, items.length, next, loading, load]);

  if (!user) return null;
  const label = unread > 0 ? `Оповещения, ${unread}` : "Оповещения";

  const mark = async (id?: string) => {
    try {
      await readFn({ data: id ? { id } : { all: true } });
      setItems((current) =>
        current.map((item) => (!id || item.id === id ? { ...item, unread: false } : item)),
      );
      setUnread((current) => {
        if (!id) return 0;
        const row = items.find((item) => item.id === id);
        return row?.unread ? Math.max(0, current - 1) : current;
      });
    } catch {
      /* The row still opens. The server already wrote the failure. */
    }
  };

  const onScroll = () => {
    const node = scrollerRef.current;
    const cursor = nextRef.current;
    if (!node || !cursor) return;
    if (node.scrollHeight - node.scrollTop - node.clientHeight < 48) void load(cursor);
  };

  return (
    <div className={`notice-bell${open ? " is-open" : ""}`} ref={rootRef}>
      <button
        type="button"
        className={`icon-btn${unread > 0 ? " favorite-count message-count has-items" : ""}`}
        aria-label={label}
        title="Оповещения"
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="dialog"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="count-glyph">
          <NoticeBellIcon />
          {unread > 0 ? (
            <span className="favorite-count__n">{unread > 99 ? "99+" : unread}</span>
          ) : null}
        </span>
      </button>
      {open ? (
        <div
          className="notice-panel"
          id={panelId}
          role="dialog"
          aria-label="Оповещения"
          ref={scrollerRef}
          onScroll={onScroll}
        >
          <div className="notice-panel__bar">
            <strong>Оповещения</strong>
            {unread > 0 ? (
              <button type="button" className="notice-panel__all" onClick={() => void mark()}>
                Прочитать все
              </button>
            ) : null}
          </div>
          {items.length === 0 ? (
            loading ? <NoticeSkeletonRows count={4} /> : <p className="notice-panel__empty">Оповещений нет</p>
          ) : (
            <ul className="notice-list">
              {items.map((item) => (
                <li key={item.id}>
                  <a
                    className={item.unread ? "notice-row is-unread" : "notice-row"}
                    href={item.href}
                    onClick={(event) => {
                      event.preventDefault();
                      void mark(item.id);
                      setOpen(false);
                      void router.navigate({ href: item.href });
                    }}
                  >
                    <NoticeTypeIcon kind={item.kind} />
                    <span className="notice-row__title">{item.title}</span>
                    <time dateTime={item.at}>{noticeWhen(item.at)}</time>
                    <span className="notice-row__detail">{item.detail}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          {loading && items.length > 0 ? <NoticeSkeletonRows count={2} /> : null}
        </div>
      ) : null}
    </div>
  );
}
