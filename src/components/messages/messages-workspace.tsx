import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { CabinetNotice } from "@/components/cabinet";
import { ConversationList } from "@/components/messages/conversation-list";
import { RecentTrainers } from "@/components/messages/recent-trainers";
import { useMessaging, useNoteMessagesRead, useRefreshMessages } from "@/components/messages/messages-live";
import { ConversationThread, type ThreadMessage } from "@/components/messages/conversation-thread";
import type { ComposerFile } from "@/components/messages/message-composer";
import { authErrorMessage } from "@/lib/auth/errors";
import {
  blockPairFn,
  deleteConversationFn,
  unblockPairFn,
  editMessageFn,
  listConversationsFn,
  listMessagesFn,
  markConversationReadFn,
  reactMessageFn,
  reportMessageFn,
  answerClubLinkFn,
  answerSessionFn,
  proposeClubLinkFn,
  unlinkClubTrainerFn,
  proposeSessionFn,
  clubTrainerNoteFn,
  sendMessageFn,
  uploadMessageFileFn,
} from "@/lib/messages/functions";
import { newMessageClientId } from "@/lib/messages/attachments";
import {
  clearPassDraft,
  readPassDraft,
  withPassBody,
  type PassCard,
} from "@/lib/messages/pass-card";
import { backShouldOpenDialogList, isMessageThreadPath, messageListPath, PHONE_SHEET } from "@/lib/messages/phone-history";
import { DAILY_TRAINER_LIMIT_MESSAGE, type ConversationCursor, type ConversationListItem, type MessageCursor, type MessageDto } from "@/lib/messages/schemas";
import type { PublishedTrainer } from "@/lib/catalog/published-trainers";
import type { TrainerPriceMap } from "@/lib/catalog/trainer-price";
import type { TrainerRatingSnapshot } from "@/lib/catalog/trainer-popularity";
import { useIsMobile } from "@/hooks/use-mobile";

const quietLists = new Set<string>();

/**
 * The phone back button follows browser history. A dialog opened from a profile,
 * a notification, or a fresh tab has no list entry under it, so back leaves the
 * messages page. Put the dialog list behind the current entry without a render:
 * the history patch notifies the router, so this uses the original methods.
 */
function placeDialogListBehind(listPath: string) {
  const threadHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (window.location.pathname === listPath || !threadHref.startsWith(`${listPath}/`)) return;
  const state = window.history.state;
  if (!state || typeof state !== "object" || state.messagesListBehind) return;
  const index = typeof state.__TSR_index === "number" ? state.__TSR_index : 0;
  const listKey = `dialogs-${state.key ?? index}`;
  History.prototype.replaceState.call(window.history, {
    ...state,
    __TSR_index: index - 1,
    key: listKey,
    __TSR_key: listKey,
  }, "", listPath);
  History.prototype.pushState.call(window.history, { ...state, messagesListBehind: true }, "", threadHref);
}

function mergeById<T extends { id: string | number }>(first: T[], extra: T[]) {
  const seen = new Set(first.map((item) => item.id));
  return [...first, ...extra.filter((item) => !seen.has(item.id))];
}

function readDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("Файл не прочитан."));
    reader.readAsDataURL(file);
  });
}

export function MessagesWorkspace({
  view,
  conversationId,
  openError,
  holdOpen = false,
  recentTrainers = [],
  ratings = {},
  prices = {},
}: {
  view: "own" | "inbox";
  conversationId: string | null;
  openError?: string | null;
  /** A card click is still resolving its own dialog. Do not open the newest row. */
  holdOpen?: boolean;
  /** Published cards this browser opened. Shown only on an empty account inbox. */
  recentTrainers?: PublishedTrainer[];
  ratings?: Record<string, TrainerRatingSnapshot>;
  prices?: TrainerPriceMap;
}) {
  const mobile = useIsMobile();
  const router = useRouter();
  const navigate = useNavigate();
  const trainerHold = useRouterState({
    select: (state) => {
      const trainer = (state.location.search as { trainer?: unknown }).trainer;
      return typeof trainer === "string" && trainer.length > 0;
    },
  });
  const messaging = useMessaging();
  const noteRead = useNoteMessagesRead();
  const refreshMessages = useRefreshMessages();
  const queryClient = useQueryClient();
  const listFn = useServerFn(listConversationsFn);
  const messagesFn = useServerFn(listMessagesFn);
  const sendFn = useServerFn(sendMessageFn);
  const noteFn = useServerFn(clubTrainerNoteFn);
  const aboutSlug = useRouterState({
    select: (state) => {
      const about = (state.location.search as { about?: unknown }).about;
      return typeof about === "string" ? about.trim().slice(0, 30) : "";
    },
  });
  const [aboutOff, setAboutOff] = useState(false);
  useEffect(() => setAboutOff(false), [conversationId, aboutSlug]);
  const liveAbout = aboutOff ? "" : aboutSlug;
  const aboutNote = useQuery({
    queryKey: ["club-trainer-note", conversationId, liveAbout],
    queryFn: () => noteFn({ data: { conversationId: conversationId!, trainerSlug: liveAbout } }),
    enabled: Boolean(conversationId && liveAbout),
  });
  function clearAbout() {
    setAboutOff(true);
    const url = new URL(window.location.href);
    if (!url.searchParams.has("about")) return;
    url.searchParams.delete("about");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }
  const [passDraft, setPassDraft] = useState<PassCard | null>(null);
  const passDraftRef = useRef(passDraft);
  passDraftRef.current = passDraft;
  const proposeFn = useServerFn(proposeSessionFn);
  const proposeLinkFn = useServerFn(proposeClubLinkFn);
  const unlinkFn = useServerFn(unlinkClubTrainerFn);
  const answerFn = useServerFn(answerSessionFn);
  const answerLinkFn = useServerFn(answerClubLinkFn);
  const editFn = useServerFn(editMessageFn);
  const uploadFn = useServerFn(uploadMessageFileFn);
  const markFn = useServerFn(markConversationReadFn);
  const blockFn = useServerFn(blockPairFn);
  const deleteFn = useServerFn(deleteConversationFn);
  const unblockFn = useServerFn(unblockPairFn);
  const reportFn = useServerFn(reportMessageFn);
  const likeFn = useServerFn(reactMessageFn);
  const [extraItems, setExtraItems] = useState<ConversationListItem[]>([]);
  const [listCursor, setListCursor] = useState<ConversationCursor | null | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [older, setOlder] = useState<MessageDto[]>([]);
  const [messageCursor, setMessageCursor] = useState<MessageCursor | null | undefined>(undefined);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [pending, setPending] = useState<ThreadMessage[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [limitOpen, setLimitOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [likeOverride, setLikeOverride] = useState<Map<number, boolean>>(new Map());
  const likeLock = useRef(new Set<number>());

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const listQuery = useQuery({
    queryKey: ["conversations", view, search],
    queryFn: () => listFn({ data: { view, query: search.length >= 2 ? search : undefined } }),
    placeholderData: (previous) => previous,
  });
  const threadQuery = useQuery({
    queryKey: ["messages", conversationId],
    queryFn: () => messagesFn({ data: { conversationId: conversationId! } }),
    enabled: Boolean(conversationId),
  });

  useEffect(() => {
    setExtraItems([]);
    setListCursor(undefined);
  }, [view, search]);

  useEffect(() => {
    setOlder([]);
    setMessageCursor(undefined);
    setPending([]);
    setActionError(null);
    setLikeOverride(new Map());
  }, [conversationId]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void listQuery.refetch();
      if (conversationId) void threadQuery.refetch();
    };
    document.addEventListener("visibilitychange", onVisible);
    const presenceTimer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void listQuery.refetch();
    }, 30_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(presenceTimer);
    };
  }, [conversationId, listQuery, threadQuery]);

  const scanned = useRef(messaging.total);
  useEffect(() => {
    if (scanned.current === messaging.total) return;
    scanned.current = messaging.total;
    void listQuery.refetch();
    if (conversationId) void threadQuery.refetch();
  }, [messaging.total, conversationId, listQuery, threadQuery]);

  const shouldMark = Boolean(threadQuery.data?.canMarkRead);
  const shouldMarkRef = useRef(shouldMark);
  shouldMarkRef.current = shouldMark;
  const markedUpTo = useRef(0);
  const markedFor = useRef("");
  const notedUnread = useRef<{ id: string; left: number } | null>(null);
  const itemsRef = useRef<ConversationListItem[]>([]);
  const chronologicalRef = useRef<ThreadMessage[]>([]);
  const markSeen = (messageId: number) => {
    if (!conversationId || !shouldMarkRef.current || messageId <= 0) return;
    if (markedFor.current !== conversationId) {
      markedFor.current = conversationId;
      markedUpTo.current = 0;
      notedUnread.current = null;
    }
    const left = chronologicalRef.current.filter((message) => !message.mine && message.id > messageId).length;
    if (!notedUnread.current) {
      const before = itemsRef.current.find((item) => item.id === conversationId)?.unread ?? left;
      notedUnread.current = { id: conversationId, left: before };
    }
    const drop = notedUnread.current.left - left;
    if (drop > 0) {
      notedUnread.current.left = left;
      noteRead(view === "own" ? "own" : "inbox", drop);
      queryClient.setQueriesData<{ items: ConversationListItem[] }>({ queryKey: ["conversations", view] }, (current) => {
        if (!current?.items) return current;
        return {
          ...current,
          items: current.items.map((item) => item.id === conversationId ? { ...item, unread: left } : item),
        };
      });
      setExtraItems((current) => current.map((item) => item.id === conversationId ? { ...item, unread: left } : item));
    }
    if (messageId <= markedUpTo.current) return;
    markedUpTo.current = messageId;
    void markFn({ data: { conversationId, lastMessageId: messageId } })
      .then(() => {
        refreshMessages();
        void queryClient.invalidateQueries({ queryKey: ["conversations", view] });
      })
      .catch(() => {
        if (markedUpTo.current === messageId) markedUpTo.current = 0;
        notedUnread.current = null;
        void router.invalidate();
        void queryClient.invalidateQueries({ queryKey: ["conversations", view] });
      });
  };

  const items = useMemo(
    () => mergeById(listQuery.data?.items ?? [], extraItems),
    [listQuery.data?.items, extraItems],
  );
  const latestId = items[0]?.id ?? null;
  useEffect(() => {
    if (quietLists.has(view) || mobile || conversationId || openError || holdOpen || trainerHold || listQuery.isPending || !latestId) return;
    if (window.matchMedia("(max-width: 767px)").matches) return;
    void navigate({
      to: view === "own" ? "/account/messages/$conversationId" : "/me/messages/$conversationId",
      params: { conversationId: latestId },
      replace: true,
    });
  }, [mobile, conversationId, openError, holdOpen, trainerHold, listQuery.isPending, latestId, view, navigate]);
  const nextListCursor = listCursor === undefined ? listQuery.data?.nextCursor ?? null : listCursor;
  const serverMessages = threadQuery.data?.messages ?? [];
  const confirmed = new Set(serverMessages.map((message) => message.clientId));
  const localPending = pending.filter((message) => !confirmed.has(message.clientId));
  const chronological = [
    ...older,
    ...serverMessages.slice().reverse(),
    ...localPending,
  ];
  const seen = new Set<string>();
  const messages = chronological.filter((message) => {
    const key = message.clientId || String(message.id);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  itemsRef.current = items;
  chronologicalRef.current = messages;
  const shownMessages = likeOverride.size === 0
    ? messages
    : messages.map((message) => likeOverride.has(message.id) ? { ...message, liked: likeOverride.get(message.id)! } : message);
  async function like(messageId: number) {
    if (likeLock.current.has(messageId)) return;
    const current = shownMessages.find((message) => message.id === messageId);
    const next = !(current?.liked ?? false);
    likeLock.current.add(messageId);
    setLikeOverride((map) => new Map(map).set(messageId, next));
    try {
      const result = await likeFn({ data: { messageId } });
      setLikeOverride((map) => new Map(map).set(messageId, result.liked));
      await threadQuery.refetch();
    } catch (error) {
      setLikeOverride((map) => {
        const copy = new Map(map);
        copy.delete(messageId);
        return copy;
      });
      setActionError(authErrorMessage(error));
    } finally {
      likeLock.current.delete(messageId);
    }
  }
  const nextMessageCursor = messageCursor === undefined ? threadQuery.data?.nextCursor ?? null : messageCursor;
  const passSlug = threadQuery.data?.trainerSlug ?? "";
  useEffect(() => {
    setPassDraft(passSlug ? readPassDraft(passSlug) : null);
  }, [passSlug, conversationId]);
  function clearPass() {
    if (passSlug) clearPassDraft(passSlug);
    setPassDraft(null);
  }

  async function send(body: string, files: ComposerFile[] = [], clientId?: string, replyToId?: number) {
    if (!conversationId) return;
    const id = clientId ?? newMessageClientId();
    const outgoing = withPassBody(body, passDraftRef.current);
    const optimistic: ThreadMessage = {
      id: -Date.now(),
      conversationId,
      senderId: "me",
      body: outgoing,
      clientId: id,
      createdAt: new Date().toISOString(),
      deleted: false,
      mine: true,
      side: threadQuery.data?.counterpart.kind === "user" ? "trainer" : "user",
      receipt: null,
      liked: false,
      peerLiked: false,
      session: null,
      clubLink: null,
      about: aboutNote.data ?? null,
      editedAt: null,
      canEdit: false,
      replyTo: replyToId ? { id: replyToId, preview: "Цитата" } : null,
      attachments: [],
      pendingNames: files.map((file) => file.name),
      localFiles: files,
      status: "sending",
    };
    setPending((current) => [...current.filter((item) => item.clientId !== id), optimistic]);
    setActionError(null);
    try {
      const attachmentIds: string[] = [];
      for (const file of files) {
        const dataUrl = await readDataUrl(file.file);
        const saved = await uploadFn({
          data: { id: file.id, conversationId, clientId: id, fileName: file.name, dataUrl },
        });
        attachmentIds.push(saved.id);
      }
      await sendFn({
        data: {
          conversationId,
          body: outgoing,
          clientId: id,
          attachmentIds,
          replyToId,
          aboutTrainerSlug: aboutNote.data ? liveAbout : undefined,
        },
      });
      if (aboutNote.data) clearAbout();
      if (passDraftRef.current) clearPass();
      const before = itemsRef.current.find((item) => item.id === conversationId)?.unread ?? 0;
      if (before > 0) {
        noteRead(view === "own" ? "own" : "inbox", before);
        notedUnread.current = { id: conversationId, left: 0 };
        queryClient.setQueriesData<{ items: ConversationListItem[] }>({ queryKey: ["conversations", view] }, (current) => {
          if (!current?.items) return current;
          return {
            ...current,
            items: current.items.map((item) => item.id === conversationId ? { ...item, unread: 0 } : item),
          };
        });
        setExtraItems((current) => current.map((item) => item.id === conversationId ? { ...item, unread: 0 } : item));
      }
      refreshMessages();
      await threadQuery.refetch();
      setPending((current) => current.filter((item) => item.clientId !== id));
      await listQuery.refetch();
    } catch (error) {
      const message = authErrorMessage(error);
      if (message === DAILY_TRAINER_LIMIT_MESSAGE) {
        setPending((current) => current.filter((item) => item.clientId !== id));
        setActionError(message);
        setLimitOpen(true);
        return;
      }
      setPending((current) => current.map((item) => item.clientId === id ? { ...item, status: "failed" as const } : item));
      setActionError(message);
    }
  }

  async function run(action: () => Promise<unknown>, done?: string) {
    if (!conversationId) return;
    setBusy(true);
    setActionError(null);
    try {
      await action();
      if (done) toast(done);
      await threadQuery.refetch();
      await listQuery.refetch();
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      void router.invalidate();
    } catch (error) {
      setActionError(authErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const limitMessage = openError === DAILY_TRAINER_LIMIT_MESSAGE || actionError === DAILY_TRAINER_LIMIT_MESSAGE
    ? DAILY_TRAINER_LIMIT_MESSAGE
    : null;
  useEffect(() => {
    if (limitMessage) setLimitOpen(true);
  }, [limitMessage]);
  const threadPath = view === "own" ? "/account/messages/$conversationId" : "/me/messages/$conversationId";
  const listPath = view === "own" ? "/account/messages" : "/me/messages";
  const openedFromList = useRef(false);
  const threadPathRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    threadPathRef.current = window.matchMedia(PHONE_SHEET).matches && conversationId
      ? window.location.pathname
      : null;
  }, [conversationId]);
  useEffect(() => {
    const onPop = () => {
      const from = threadPathRef.current;
      const to = window.location.pathname;
      if (!from || !backShouldOpenDialogList(from, to)) return;
      const list = messageListPath(from);
      if (!list) return;
      threadPathRef.current = null;
      window.setTimeout(() => {
        const path = window.location.pathname;
        if (messageListPath(path) === list && !isMessageThreadPath(path)) return;
        if (list === "/account/messages") void navigate({ to: "/account/messages", search: {} });
        else void navigate({ to: "/me/messages", search: {} });
      }, 0);
    };
    window.addEventListener("popstate", onPop, true);
    return () => window.removeEventListener("popstate", onPop, true);
  }, [navigate]);
  useLayoutEffect(() => {
    const phone = window.matchMedia(PHONE_SHEET).matches;
    if (!conversationId) {
      if (phone) openedFromList.current = true;
      return;
    }
    if (!phone || openedFromList.current || window.history.state?.messagesListBehind) return;
    placeDialogListBehind(listPath);
  }, [conversationId, listPath]);
  useEffect(() => {
    const thread = threadQuery.data;
    if (!conversationId || !thread || thread.conversationId !== conversationId || thread.listed) return;
    quietLists.add(view);
    void navigate({ to: listPath, replace: true });
  }, [conversationId, threadQuery.data, view, navigate, listPath]);
  const openAt = (id: string) => {
    void navigate({ to: threadPath, params: { conversationId: id }, search: {} });
  };
  const openIndex = conversationId ? items.findIndex((item) => item.id === conversationId) : -1;
  const previousId = openIndex > 0 ? items[openIndex - 1]?.id ?? null : null;
  const nextId = openIndex >= 0 && openIndex < items.length - 1 ? items[openIndex + 1]?.id ?? null : null;
  const shown = (message: string | null | undefined) => message === DAILY_TRAINER_LIMIT_MESSAGE ? null : message ?? null;
  const threadError = shown(openError) || shown(actionError) || (threadQuery.error ? shown(authErrorMessage(threadQuery.error)) : null);
  const listError = listQuery.error ? authErrorMessage(listQuery.error) : null;
  const showRecent = view === "own"
    && recentTrainers.length > 0
    && !conversationId
    && !(listQuery.isPending && !listQuery.data)
    && !listError
    && items.length === 0
    && searchInput.trim().length < 2;

  return (
    <div className={`direct${mobile ? " is-mobile" : ""}${conversationId ? " is-thread is-open" : ""}${showRecent ? " is-suggest" : ""}`}>
      <ConversationList
        view={view}
        items={items}
        activeId={conversationId}
        loading={listQuery.isPending && !listQuery.data}
        error={listError}
        empty={showRecent ? <RecentTrainers trainers={recentTrainers} ratings={ratings} prices={prices} /> : null}
        hasMore={Boolean(nextListCursor)}
        loadingMore={loadingMore}
        query={searchInput}
        onQuery={setSearchInput}
        onMore={() => {
          if (!nextListCursor) return;
          setLoadingMore(true);
          void listFn({ data: { view, cursor: nextListCursor, query: search.length >= 2 ? search : undefined } })
            .then((page) => {
              setExtraItems((current) => mergeById(current, page.items));
              setListCursor(page.nextCursor);
            })
            .catch((error) => setActionError(authErrorMessage(error)))
            .finally(() => setLoadingMore(false));
        }}
      />
      <ConversationThread
        view={view}
        thread={threadQuery.data ?? null}
        messages={shownMessages}
        onLike={(messageId) => void like(messageId)}
        loading={Boolean(conversationId) && threadQuery.isPending}
        error={conversationId ? threadError : shown(openError)}
        hasEarlier={Boolean(nextMessageCursor)}
        loadingEarlier={loadingEarlier}
        onEarlier={() => {
          if (!conversationId || !nextMessageCursor) return;
          setLoadingEarlier(true);
          void messagesFn({ data: { conversationId, cursor: nextMessageCursor } })
            .then((page) => {
              setOlder((current) => [...page.messages.slice().reverse(), ...current]);
              setMessageCursor(page.nextCursor);
            })
            .catch((error) => setActionError(authErrorMessage(error)))
            .finally(() => setLoadingEarlier(false));
        }}
        onSend={(body, files, replyToId) => send(body, files, undefined, replyToId)}
        about={aboutNote.data ?? null}
        onClearAbout={clearAbout}
        pass={passDraft}
        onClearPass={clearPass}
        onPropose={async (slots) => {
          if (!conversationId) return;
          await proposeFn({ data: { conversationId, slots, clientId: newMessageClientId(), aboutTrainerSlug: aboutNote.data ? liveAbout : undefined } });
          if (aboutNote.data) clearAbout();
          await threadQuery.refetch();
          await listQuery.refetch();
        }}
        onLinkTrainer={async (clubSlug) => {
          if (!conversationId) return;
          setActionError(null);
          try {
            await proposeLinkFn({ data: { conversationId, clubSlug } });
            await threadQuery.refetch();
            await listQuery.refetch();
          } catch (error) {
            setActionError(authErrorMessage(error));
            throw error;
          }
        }}
        onUnlinkTrainer={async () => {
          if (!conversationId) return;
          setActionError(null);
          try {
            await unlinkFn({ data: { conversationId } });
            await threadQuery.refetch();
            await listQuery.refetch();
          } catch (error) {
            setActionError(authErrorMessage(error));
            throw error;
          }
        }}
        onAnswer={async (requestId, action, slot, slots, note) => {
          await answerFn({ data: { requestId, action, slot: slot || undefined, slots, note: note?.trim() || undefined } });
          await threadQuery.refetch();
          await listQuery.refetch();
        }}
        onClubLinkAnswer={async (requestId, action) => {
          await answerLinkFn({ data: { requestId, action } });
          await threadQuery.refetch();
          await listQuery.refetch();
        }}
        onEdit={async (messageId, body) => {
          if (!conversationId) return;
          setActionError(null);
          try {
            await editFn({ data: { messageId, body } });
            await threadQuery.refetch();
            await listQuery.refetch();
          } catch (error) {
            setActionError(authErrorMessage(error));
            throw error;
          }
        }}
        onRetry={(message) => void send(message.body, message.localFiles ?? [], message.clientId, message.replyTo?.id)}
        onReport={async (reason, comment) => {
          if (!conversationId) return;
          const result = await reportFn({ data: { conversationId, reason, comment } });
          toast(result.duplicate ? "Вы уже жаловались на эту переписку." : "Жалоба отправлена. Администратор получит письмо.");
        }}
        onBlock={() => void run(() => blockFn({ data: { conversationId: conversationId! } }), "Сообщения в этом диалоге остановлены")}
        onUnblock={() => void run(() => unblockFn({ data: { conversationId: conversationId! } }), "Диалог снова открыт")}
        onDelete={() => {
          if (!conversationId || busy) return;
          setBusy(true);
          setActionError(null);
          void deleteFn({ data: { conversationId } })
            .then(async () => {
              toast("Диалог удалён");
              quietLists.add(view);
              await listQuery.refetch();
              void router.invalidate();
              await navigate({ to: listPath, replace: true });
            })
            .catch((error) => setActionError(authErrorMessage(error)))
            .finally(() => setBusy(false));
        }}
        busy={busy}
        onBack={mobile ? () => {
          if (router.history.length > 1) router.history.back();
          else if (listPath === "/account/messages") void navigate({ to: "/account/messages", search: {}, replace: true });
          else void navigate({ to: "/me/messages", search: {}, replace: true });
        } : undefined}
        onDismiss={() => {
          quietLists.add(view);
          void navigate({ to: listPath, replace: true });
        }}
        onPrevious={previousId ? () => openAt(previousId) : undefined}
        onNext={nextId ? () => openAt(nextId) : undefined}
        onSeen={markSeen}
      />
      {limitOpen && limitMessage ? (
        <CabinetNotice
          title="Лимит на сегодня"
          message={limitMessage}
          onClose={() => setLimitOpen(false)}
        />
      ) : null}
    </div>
  );
}
