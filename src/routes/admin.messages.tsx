import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { CabinetFilterBar } from "@/components/cabinet";
import { CabinetIconBtn } from "@/components/cabinet-col-head";
import { ReportStatusMark } from "@/components/club-status-mark";
import { ConversationList } from "@/components/messages/conversation-list";
import { ConversationThread, type ThreadMessage } from "@/components/messages/conversation-thread";
import { useNoteMessagesRead, useRefreshMessages } from "@/components/messages/messages-live";
import type { ComposerFile } from "@/components/messages/message-composer";
import { TablePager, useTablePage } from "@/components/table-pager";
import { useIsMobile } from "@/hooks/use-mobile";
import { authErrorMessage } from "@/lib/auth/errors";
import { hideReportedBlogCommentFn } from "@/lib/blog/functions";
import { newMessageClientId } from "@/lib/messages/attachments";
import {
  clearPassDraft,
  readPassDraft,
  withPassBody,
  type PassCard,
} from "@/lib/messages/pass-card";
import {
  blockPairFn,
  deleteConversationFn,
  unblockPairFn,
  closeConversationFn,
  dismissReportFn,
  answerClubLinkFn,
  answerSessionFn,
  editMessageFn,
  ensureConversationFn,
  proposeClubLinkFn,
  unlinkClubTrainerFn,
  proposeSessionFn,
  clubTrainerNoteFn,
  listConversationsFn,
  listMessagesFn,
  listReportsFn,
  markConversationReadFn,
  reactMessageFn,
  sendMessageFn,
  uploadMessageFileFn,
} from "@/lib/messages/functions";
import { PHONE_SHEET } from "@/lib/messages/phone-history";
import type { ConversationCursor, ConversationListItem, ReportRow } from "@/lib/messages/schemas";

const STATUS_LABEL = {
  new: "Новая",
  reviewed: "Разобрана",
  dismissed: "Отклонена",
} as const;

export const Route = createFileRoute("/admin/messages")({
  validateSearch: (search: Record<string, unknown>) => {
    const trainer = typeof search.trainer === "string" ? search.trainer.trim().slice(0, 30) : "";
    const conversation = typeof search.conversation === "string" && /^[0-9a-f-]{36}$/i.test(search.conversation)
      ? search.conversation
      : "";
    const about = typeof search.about === "string" ? search.about.trim().slice(0, 30) : "";
    return {
      ...(trainer ? { trainer } : {}),
      ...(conversation ? { conversation } : {}),
      ...(about ? { about } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Сообщения · кабинет администратора · Я ищу тренера на trenio.by" },
      { name: "description", content: "Переписки и жалобы на них." },
      { name: "robots", content: "noindex,follow" },
    ],
  }),
  component: AdminMessagesPage,
});

function countLabel(value: number | undefined, pending: boolean) {
  return pending ? "…" : String(value ?? 0);
}

function readDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("Файл не прочитан."));
    reader.readAsDataURL(file);
  });
}

function AdminMessagesPage() {
  const conversationsFn = useServerFn(listConversationsFn);
  const reportsFn = useServerFn(listReportsFn);
  const [tab, setTab] = useState<"threads" | "reports">("threads");
  const threads = useQuery({
    queryKey: ["conversations", "staff"],
    queryFn: () => conversationsFn({ data: { view: "staff" } }),
  });
  const reports = useQuery({
    queryKey: ["reports"],
    queryFn: () => reportsFn({ data: {} }),
  });

  return (
    <article className="cabinet-card">
      <div className="cabinet-tabs" role="tablist" aria-label="Сообщения">
        <button type="button" role="tab" aria-selected={tab === "threads"} onClick={() => setTab("threads")}>
          {`Переписки (${countLabel(threads.data?.total, threads.isPending)})`}
        </button>
        <button type="button" role="tab" aria-selected={tab === "reports"} onClick={() => setTab("reports")}>
          {`Жалобы (${countLabel(reports.data?.length, reports.isPending)})`}
        </button>
      </div>
      {tab === "threads" ? <StaffThreads /> : <ReportQueue reports={reports.data ?? []} pending={reports.isPending} error={reports.error} />}
    </article>
  );
}

function StaffThreads() {
  const { trainer, conversation, about } = Route.useSearch();
  const navigate = useNavigate();
  const ensure = useServerFn(ensureConversationFn);
  const mobile = useIsMobile();
  const listFn = useServerFn(listConversationsFn);
  const messagesFn = useServerFn(listMessagesFn);
  const sendFn = useServerFn(sendMessageFn);
  const proposeFn = useServerFn(proposeSessionFn);
  const proposeLinkFn = useServerFn(proposeClubLinkFn);
  const unlinkFn = useServerFn(unlinkClubTrainerFn);
  const noteFn = useServerFn(clubTrainerNoteFn);
  const answerFn = useServerFn(answerSessionFn);
  const answerLinkFn = useServerFn(answerClubLinkFn);
  const editFn = useServerFn(editMessageFn);
  const uploadFn = useServerFn(uploadMessageFileFn);
  const queryClient = useQueryClient();
  const noteRead = useNoteMessagesRead();
  const refreshMessages = useRefreshMessages();
  const markFn = useServerFn(markConversationReadFn);
  const blockFn = useServerFn(blockPairFn);
  const deleteFn = useServerFn(deleteConversationFn);
  const unblockFn = useServerFn(unblockPairFn);
  const [openId, setOpenId] = useState<string | null>(conversation || null);
  const likeFn = useServerFn(reactMessageFn);
  const [likeOverride, setLikeOverride] = useState<Map<number, boolean>>(new Map());
  const likeLock = useRef(new Set<number>());
  useEffect(() => {
    setLikeOverride(new Map());
  }, [openId]);
  useEffect(() => {
    if (!window.matchMedia(PHONE_SHEET).matches || !openId) return;
    if (window.history.state?.adminDialog !== openId) {
      const prior = window.history.state;
      const index = typeof prior?.__TSR_index === "number" ? prior.__TSR_index : 0;
      History.prototype.pushState.call(window.history, {
        ...(prior && typeof prior === "object" ? prior : {}),
        __TSR_index: index + 1,
        adminDialog: openId,
      }, "", window.location.href);
    }
    const onPop = () => setOpenId(null);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [openId]);
  const [opening, setOpening] = useState(Boolean(trainer));
  const [quiet, setQuiet] = useState(false);
  const [extra, setExtra] = useState<ConversationListItem[]>([]);
  const [cursor, setCursor] = useState<ConversationCursor | null | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);
  useEffect(() => {
    setExtra([]);
    setCursor(undefined);
  }, [search]);
  const list = useQuery({
    queryKey: ["conversations", "staff", search],
    queryFn: () => listFn({ data: { view: "staff", query: search.length >= 2 ? search : undefined } }),
    placeholderData: (previous) => previous,
  });
  const thread = useQuery({
    queryKey: ["messages", openId, "staff"],
    queryFn: () => messagesFn({ data: { conversationId: openId! } }),
    enabled: Boolean(openId),
  });
  const [aboutOff, setAboutOff] = useState(false);
  useEffect(() => setAboutOff(false), [openId, about]);
  const liveAbout = aboutOff ? "" : (about ?? "");
  const aboutNote = useQuery({
    queryKey: ["club-trainer-note", openId, liveAbout],
    queryFn: () => noteFn({ data: { conversationId: openId!, trainerSlug: liveAbout } }),
    enabled: Boolean(openId && liveAbout),
  });
  function clearAbout() {
    setAboutOff(true);
  }
  const [passDraft, setPassDraft] = useState<PassCard | null>(null);
  const passDraftRef = useRef(passDraft);
  passDraftRef.current = passDraft;
  const passSlug = thread.data?.trainerSlug ?? "";
  useEffect(() => {
    setPassDraft(passSlug ? readPassDraft(passSlug) : null);
  }, [passSlug, openId]);
  function clearPass() {
    if (passSlug) clearPassDraft(passSlug);
    setPassDraft(null);
  }
  const items = useMemo(() => {
    const first = list.data?.items ?? [];
    const seen = new Set(first.map((item) => item.id));
    return [...first, ...extra.filter((item) => !seen.has(item.id))];
  }, [list.data?.items, extra]);
  const latestId = items[0]?.id ?? null;
  useEffect(() => {
    if (!trainer) return;
    let cancelled = false;
    setOpening(true);
    setError(null);
    void ensure({ data: { trainerProfileSlug: trainer } })
      .then((result) => {
        if (cancelled) return;
        setOpenId(result.conversationId);
        setOpening(false);
        void navigate({
          to: "/admin/messages",
          search: about ? { conversation: result.conversationId, about } : { conversation: result.conversationId },
          replace: true,
        });
      })
      .catch((err) => {
        if (!cancelled) setError(authErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setOpening(false);
      });
    return () => {
      cancelled = true;
    };
  }, [trainer, about, ensure, navigate]);
  useEffect(() => {
    if (conversation) setOpenId(conversation);
  }, [conversation]);
  useEffect(() => {
    if (quiet || mobile || openId || opening || trainer || conversation || list.isPending || !latestId) return;
    if (window.matchMedia("(max-width: 767px)").matches) return;
    setOpenId(latestId);
  }, [quiet, mobile, openId, opening, trainer, conversation, list.isPending, latestId]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void list.refetch();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [list]);
  const canMark = Boolean(thread.data?.canMarkRead);
  const canMarkRef = useRef(canMark);
  canMarkRef.current = canMark;
  const markedUpTo = useRef(0);
  const markedFor = useRef("");
  const notedUnread = useRef<{ id: string; left: number } | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const messagesRef = useRef<ThreadMessage[]>([]);
  const paintUnread = (id: string, unread: number) => {
    queryClient.setQueriesData<{ items: ConversationListItem[] }>({ queryKey: ["conversations", "staff"] }, (current) => {
      if (!current?.items) return current;
      return {
        ...current,
        items: current.items.map((item) => item.id === id ? { ...item, unread } : item),
      };
    });
    setExtra((current) => current.map((item) => item.id === id ? { ...item, unread } : item));
  };
  const markSeen = (messageId: number) => {
    if (!openId || !canMarkRef.current || messageId <= 0) return;
    if (markedFor.current !== openId) {
      markedFor.current = openId;
      markedUpTo.current = 0;
      notedUnread.current = null;
    }
    const left = messagesRef.current.filter((message) => !message.mine && message.id > messageId).length;
    if (!notedUnread.current) {
      const before = itemsRef.current.find((item) => item.id === openId)?.unread ?? left;
      notedUnread.current = { id: openId, left: before };
    }
    const drop = notedUnread.current.left - left;
    if (drop > 0) {
      notedUnread.current.left = left;
      noteRead(thread.data?.counterpart.kind === "trainer" ? "own" : "inbox", drop);
      paintUnread(openId, left);
    }
    if (messageId <= markedUpTo.current) return;
    markedUpTo.current = messageId;
    void markFn({ data: { conversationId: openId, lastMessageId: messageId } })
      .then(() => {
        refreshMessages();
        void queryClient.invalidateQueries({ queryKey: ["conversations", "staff"] });
      })
      .catch(() => {
        if (markedUpTo.current === messageId) markedUpTo.current = 0;
        notedUnread.current = null;
        refreshMessages();
        void queryClient.invalidateQueries({ queryKey: ["conversations", "staff"] });
      });
  };
  const next = cursor === undefined ? list.data?.nextCursor ?? null : cursor;
  const messages: ThreadMessage[] = (thread.data?.messages ?? []).slice().reverse().map((message) => (
    likeOverride.has(message.id) ? { ...message, liked: likeOverride.get(message.id)! } : message
  ));
  messagesRef.current = messages;
  const openIndex = openId ? items.findIndex((item) => item.id === openId) : -1;

  async function send(body: string, files: ComposerFile[] = [], replyToId?: number) {
    if (!openId || !thread.data?.canWrite) return;
    const clientId = newMessageClientId();
    const outgoing = withPassBody(body, passDraftRef.current);
    setBusy(true);
    setError(null);
    try {
      const attachmentIds: string[] = [];
      for (const file of files) {
        const dataUrl = await readDataUrl(file.file);
        const saved = await uploadFn({
          data: { id: file.id, conversationId: openId, clientId, fileName: file.name, dataUrl },
        });
        attachmentIds.push(saved.id);
      }
      await sendFn({
        data: {
          conversationId: openId,
          body: outgoing,
          clientId,
          attachmentIds,
          replyToId,
          aboutTrainerSlug: aboutNote.data ? liveAbout : undefined,
        },
      });
      if (aboutNote.data) clearAbout();
      if (passDraftRef.current) clearPass();
      const before = itemsRef.current.find((item) => item.id === openId)?.unread ?? 0;
      if (before > 0) {
        noteRead(thread.data?.counterpart.kind === "trainer" ? "own" : "inbox", before);
        notedUnread.current = { id: openId, left: 0 };
        paintUnread(openId, 0);
      }
      refreshMessages();
      await thread.refetch();
      await list.refetch();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function act(action: () => Promise<unknown>, done?: string) {
    if (!openId) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      if (done) toast(done);
      await thread.refetch();
      await list.refetch();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`direct${mobile ? " is-mobile" : ""}${openId ? " is-open" : ""}${mobile && openId ? " is-thread" : ""}`}>
      <ConversationList
        view="staff"
        items={items}
        activeId={openId}
        loading={list.isPending && !list.data}
        error={list.error ? authErrorMessage(list.error) : null}
        hasMore={Boolean(next)}
        loadingMore={loadingMore}
        query={searchInput}
        onQuery={setSearchInput}
        placeholder="Имя, текст или Instagram"
        onOpen={setOpenId}
        onMore={() => {
          if (!next) return;
          setLoadingMore(true);
          void listFn({ data: { view: "staff", cursor: next, query: search.length >= 2 ? search : undefined } })
            .then((page) => {
              setExtra((current) => [...current, ...page.items]);
              setCursor(page.nextCursor);
            })
            .catch((err) => setError(authErrorMessage(err)))
            .finally(() => setLoadingMore(false));
        }}
      />
      <ConversationThread
        view="inbox"
        thread={openId ? thread.data ?? null : null}
        messages={openId ? messages : []}
        loading={Boolean(openId) && thread.isPending}
        error={error ?? (thread.error ? authErrorMessage(thread.error) : null)}
        hasEarlier={false}
        loadingEarlier={false}
        onEarlier={() => undefined}
        onSend={send}
        about={aboutNote.data ?? null}
        onClearAbout={clearAbout}
        pass={passDraft}
        onClearPass={clearPass}
        onPropose={async (slots) => {
          if (!openId) return;
          await proposeFn({ data: { conversationId: openId, slots, clientId: newMessageClientId(), aboutTrainerSlug: aboutNote.data ? liveAbout : undefined } });
          if (aboutNote.data) clearAbout();
          await thread.refetch();
          await list.refetch();
        }}
        onLinkTrainer={async (clubSlug) => {
          if (!openId) return;
          await proposeLinkFn({ data: { conversationId: openId, clubSlug } });
          await thread.refetch();
          await list.refetch();
        }}
        onUnlinkTrainer={async () => {
          if (!openId) return;
          await unlinkFn({ data: { conversationId: openId } });
          await thread.refetch();
          await list.refetch();
        }}
        onAnswer={async (requestId, action, slot, slots, note) => {
          await answerFn({ data: { requestId, action, slot, slots, note: note?.trim() || undefined } });
          await thread.refetch();
          await list.refetch();
        }}
        onClubLinkAnswer={async (requestId, action) => {
          await answerLinkFn({ data: { requestId, action } });
          await thread.refetch();
          await list.refetch();
        }}
        onEdit={async (messageId, body) => {
          setError(null);
          try {
            await editFn({ data: { messageId, body } });
            await thread.refetch();
            await list.refetch();
          } catch (err) {
            setError(authErrorMessage(err));
            throw err;
          }
        }}
        onRetry={() => undefined}
        onReport={async () => undefined}
        onBlock={() => void act(() => blockFn({ data: { conversationId: openId! } }), "Сообщения в этом диалоге остановлены")}
        onUnblock={() => void act(() => unblockFn({ data: { conversationId: openId! } }), "Диалог снова открыт")}
        onDelete={() => {
          if (!openId) return;
          const id = openId;
          void act(() => deleteFn({ data: { conversationId: id } }), "Диалог удалён").then(() => setOpenId(null));
        }}
        busy={busy}
        onBack={() => {
          if (window.history.state?.adminDialog) {
            window.history.back();
            return;
          }
          setOpenId(null);
        }}
        onLike={(messageId) => {
          if (likeLock.current.has(messageId)) return;
          const current = messages.find((message) => message.id === messageId);
          const next = !(current?.liked ?? false);
          likeLock.current.add(messageId);
          setLikeOverride((map) => new Map(map).set(messageId, next));
          void likeFn({ data: { messageId } })
            .then((result) => {
              setLikeOverride((map) => new Map(map).set(messageId, result.liked));
              return thread.refetch();
            })
            .catch((err) => {
              setLikeOverride((map) => {
                const copy = new Map(map);
                copy.delete(messageId);
                return copy;
              });
              setError(authErrorMessage(err));
            })
            .finally(() => likeLock.current.delete(messageId));
        }}
        onDismiss={() => {
          setQuiet(true);
          setOpenId(null);
        }}
        onPrevious={openIndex > 0 ? () => setOpenId(items[openIndex - 1]?.id ?? null) : undefined}
        onNext={openIndex >= 0 && openIndex < items.length - 1 ? () => setOpenId(items[openIndex + 1]?.id ?? null) : undefined}
        onSeen={markSeen}
      />
    </div>
  );
}

function ReportQueue({
  reports,
  pending,
  error,
}: {
  reports: ReportRow[];
  pending: boolean;
  error: unknown;
}) {
  const queryClient = useQueryClient();
  const messagesFn = useServerFn(listMessagesFn);
  const dismissFn = useServerFn(dismissReportFn);
  const hideCommentFn = useServerFn(hideReportedBlogCommentFn);
  const blockFn = useServerFn(blockPairFn);
  const unblockFn = useServerFn(unblockPairFn);
  const closeFn = useServerFn(closeConversationFn);
  const [status, setStatus] = useState<"" | ReportRow["status"]>("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const visible = useMemo(
    () => reports.filter((row) => !status || row.status === status),
    [reports, status],
  );
  const pager = useTablePage(visible, status);
  const opened = reports.find((row) => row.id === openId) ?? null;
  const thread = useQuery({
    queryKey: ["messages", opened?.conversationId, "staff-report"],
    queryFn: () => messagesFn({ data: { conversationId: opened!.conversationId } }),
    enabled: opened?.kind === "thread",
  });

  async function act(id: string, action: () => Promise<unknown>, done?: string) {
    setBusy(id);
    setActionError(null);
    try {
      await action();
      if (done) toast(done);
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      await thread.refetch();
    } catch (err) {
      setActionError(authErrorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const messages: ThreadMessage[] = (thread.data?.messages ?? []).slice().reverse();
  if (pending && reports.length === 0) {
    return (
      <div className="cabinet-table-wrap" role="status">
        <span className="trenio-shimmer__label">Загрузка жалоб</span>
        <table className="cabinet-table cabinet-table--club">
          <thead>
            <tr>
              <th>Кто пожаловался</th>
              <th>Тренер</th>
              <th>Переписка</th>
              <th>Причина</th>
              <th>Комментарий</th>
              <th className="is-status">Статус</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 5 }, (_, row) => (
              <tr key={row} aria-hidden="true">
                {Array.from({ length: 7 }, (_, cell) => (
                  <td key={cell}><span className="skeleton-line trenio-shimmer" /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (error) return <p className="cabinet-empty">{authErrorMessage(error)}</p>;
  if (reports.length === 0) return <p className="cabinet-empty">Жалоб пока нет.</p>;

  return (
    <>
      <CabinetFilterBar active={status ? 1 : 0}>
        <label>
          <span>Статус</span>
          <select value={status} onChange={(event) => setStatus(event.target.value as "" | ReportRow["status"])}>
            <option value="">Все статусы</option>
            <option value="new">Новые</option>
            <option value="reviewed">Разобранные</option>
            <option value="dismissed">Отклонённые</option>
          </select>
        </label>
      </CabinetFilterBar>
      {actionError ? <p className="cabinet-empty">{actionError}</p> : null}
      {visible.length === 0 ? <p className="cabinet-empty">Нет жалоб с таким фильтром.</p> : (
        <>
          <div className="cabinet-table-wrap">
            <table className="cabinet-table cabinet-table--club">
              <thead>
                <tr>
                  <th>Кто пожаловался</th>
                  <th>Тренер</th>
                  <th>Переписка</th>
                  <th>Причина</th>
                  <th>Комментарий</th>
                  <th className="is-status">Статус</th>
                  <th>Действия</th>
                </tr>
              </thead>
              <tbody>
                {pager.rows.map((row) => (
                  <tr key={row.id}>
                    <td data-label="Кто пожаловался" className="is-person">
                      <Link className="cabinet-inline-link" to="/admin/accounts/$id" params={{ id: row.reporterId }}>{row.reporterName}</Link>
                      <span className="cabinet-report-side">{row.kind === "comment" ? "Комментарий" : row.reporterSide === "trainer" ? "Тренер" : "Клиент"}</span>
                    </td>
                    <td data-label="Тренер">
                      {row.trainerSlug ? (
                        <Link className="cabinet-inline-link" to="/trainers/$slug" params={{ slug: row.trainerSlug }} search={{ src: "catalog" }}>{row.trainerName}</Link>
                      ) : (
                        row.trainerName
                      )}
                    </td>
                    <td data-label="Переписка">{row.preview}</td>
                    <td data-label="Причина">{row.reason}</td>
                    <td data-label="Комментарий" className="cabinet-report-comment">{row.comment}</td>
                    <td data-label="Статус" className="is-status">
                      <ReportStatusMark status={row.status} label={STATUS_LABEL[row.status]} />
                    </td>
                    <td data-label="Действия" className="is-actions">
                      <div className="cabinet-actions">
                        <CabinetIconBtn label="Открыть" onClick={() => setOpenId(row.id)}>
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
                        </CabinetIconBtn>
                        <CabinetIconBtn label="Отклонить" tone="reject" disabled={busy === row.id || row.status === "dismissed"} onClick={() => void act(row.id, () => dismissFn({ data: { reportId: row.id } }))}>
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                        </CabinetIconBtn>
                        {row.kind === "comment" ? (
                          <CabinetIconBtn label="Скрыть" disabled={busy === row.id || row.commentHidden} onClick={() => void act(row.id, () => hideCommentFn({ data: { id: row.id } }), "Комментарий скрыт")}>
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6A3 3 0 0 0 12 15a3 3 0 0 0 2.4-4.4M9.9 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18.5 18.5 0 0 1-3.2 4.4M6.1 6.1C3.8 7.8 2 12 2 12s3.5 7 10 7a10.4 10.4 0 0 0 4.2-.9" /></svg>
                          </CabinetIconBtn>
                        ) : (
                          <>
                            <CabinetIconBtn label="Закрыть" disabled={busy === row.id} onClick={() => void act(row.id, () => closeFn({ data: { conversationId: row.conversationId } }))}>
                              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                            </CabinetIconBtn>
                            <CabinetIconBtn label="Блок" tone="reject" disabled={busy === row.id} onClick={() => void act(row.id, () => blockFn({ data: { conversationId: row.conversationId } }), "Сообщения в этом диалоге остановлены")}>
                              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M8 12h8" /></svg>
                            </CabinetIconBtn>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePager page={pager.page} pages={pager.pages} total={pager.total} from={pager.from} to={pager.to} onPage={pager.setPage} />
        </>
      )}
      {opened?.kind === "comment" ? (
        <div className="direct-admin-thread">
          <p className="cabinet-report-note">
            <strong>Комментарий · {opened.reason}.</strong> {opened.comment}
          </p>
          <p className="cabinet-report-comment">{opened.targetText}</p>
          {opened.articleSlug ? (
            <p>
              {opened.articleCategory ? (
                <Link className="cabinet-inline-link" to="/blog/$category/$slug" params={{ category: opened.articleCategory, slug: opened.articleSlug }}>Открыть статью</Link>
              ) : (
                <Link className="cabinet-inline-link" to="/blog/$category" params={{ category: opened.articleSlug }}>Открыть статью</Link>
              )}
            </p>
          ) : null}
          <div className="cabinet-actions">
            <button type="button" disabled={busy === opened.id || opened.commentHidden} onClick={() => void act(opened.id, () => hideCommentFn({ data: { id: opened.id } }), "Комментарий скрыт")}>
              {opened.commentHidden ? "Комментарий скрыт" : "Скрыть комментарий"}
            </button>
          </div>
        </div>
      ) : opened ? (
        <div className="direct-admin-thread">
          <p className="cabinet-report-note">
            <strong>{opened.reporterSide === "trainer" ? "Тренер" : "Клиент"} · {opened.reason}.</strong> {opened.comment}
          </p>
          <ConversationThread
            view="inbox"
            thread={thread.data ?? null}
            messages={messages}
            loading={thread.isPending}
            error={thread.error ? authErrorMessage(thread.error) : null}
            hasEarlier={false}
            loadingEarlier={false}
            onEarlier={() => undefined}
            onSend={async () => undefined}
            onEdit={async () => undefined}
            onRetry={() => undefined}
            onReport={async () => undefined}
            onBlock={() => void act(opened.id, () => blockFn({ data: { conversationId: opened.conversationId } }), "Сообщения в этом диалоге остановлены")}
            onUnblock={() => void act(opened.id, () => unblockFn({ data: { conversationId: opened.conversationId } }), "Диалог снова открыт")}
            onDelete={() => undefined}
            busy={busy === opened.id}
          />
        </div>
      ) : null}
      <style>{`.direct-admin-thread { margin: 16px; min-height: 480px; } .cabinet-actions button { min-height: 44px; } .cabinet-report-side { display: block; color: var(--muted); font-size: 12px; } .cabinet-report-comment, .cabinet-report-note { white-space: pre-wrap; overflow-wrap: anywhere; } .cabinet-report-comment { max-width: 280px; } .cabinet-report-note { margin: 0 0 12px; }`}</style>
    </>
  );
}
