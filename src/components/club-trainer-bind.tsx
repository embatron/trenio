import { useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/user-avatar";
import { authErrorMessage } from "@/lib/auth/errors";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import { addClubTrainerFn, searchClubTrainersFn, type ClubTrainerCard } from "@/lib/clubs/trainers";
import { ensureConversationFn } from "@/lib/messages/functions";

const BIND_POPUP_CSS = `
.session-picker-dialog[data-state="open"] { background: #fff; opacity: 1; animation: none; }
.session-picker-dialog .session-picker__head { padding: 0 36px 0 0; text-align: left; }
.session-picker-dialog .session-picker__head h2 { text-align: left; }
.session-confirm { display: grid; gap: 12px; }
.session-confirm p { margin: 0; font-size: 14px; color: var(--muted); }
.session-confirm__actions { display: grid; gap: 8px; }
.session-confirm__back { min-height: 48px; border: 1px solid var(--line); border-radius: 999px; background: var(--white); color: var(--dark); font: inherit; font-size: 14px; cursor: pointer; }
.session-picker__send { width: 100%; min-height: 48px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 14px; font-weight: var(--fw-title); cursor: pointer; }
.session-picker__send:disabled, .session-confirm__back:disabled { opacity: 0.5; cursor: default; }
.direct-link-clubs { display: grid; gap: 8px; margin: 0; padding: 0; border: 0; }
.direct-link-clubs legend { padding: 0; color: var(--dark); font-size: 14px; font-weight: var(--fw-title); }
.direct-link-clubs label { display: flex; align-items: center; gap: 10px; min-height: 44px; font-weight: var(--fw-body); }
.direct-link-clubs input { width: 18px; height: 18px; accent-color: var(--primary); }
`;

type BindClub = { slug: string; name: string };

function bindBlockReason(trainer: ClubTrainerCard): string {
  if (trainer.bindBlock) return trainer.bindBlock;
  if (trainer.canBind) return "";
  return "Привязать можно самостоятельного тренера с подтверждённым аккаунтом.";
}

/** Club asks an independent trainer. The trainer answers in the dialog. */
export function ClubTrainerBind({
  clubSlug,
  clubs,
  home = "me",
}: {
  clubSlug: string;
  clubs: BindClub[];
  home?: "me" | "admin";
}) {
  const navigate = useNavigate();
  const search = useAuthServerFn(searchClubTrainersFn);
  const add = useAuthServerFn(addClubTrainerFn);
  const openThread = useAuthServerFn(ensureConversationFn);
  const searchRef = useRef(search);
  searchRef.current = search;
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<ClubTrainerCard[]>([]);
  const [note, setNote] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState<ClubTrainerCard | null>(null);
  const [linkClub, setLinkClub] = useState(clubSlug);
  const listId = useId();
  const searchSeq = useRef(0);
  const choices = clubs.length > 0 ? clubs : clubSlug ? [{ slug: clubSlug, name: "" }] : [];
  const askClub = choices.length > 1;
  const canBind = Boolean(picked?.canBind);

  useEffect(() => {
    const text = query.trim();
    const seq = ++searchSeq.current;
    if (text.length < 2) {
      setHits([]);
      setNote(text ? "Введите хотя бы 2 буквы." : "");
      return;
    }
    const timer = window.setTimeout(() => {
      void searchRef
        .current({ data: { slug: clubSlug, query: text } })
        .then((rows) => {
          if (seq !== searchSeq.current) return;
          setHits(rows);
          setNote(rows.length === 0 ? "Такого самостоятельного тренера нет." : "");
        })
        .catch((error: unknown) => {
          if (seq !== searchSeq.current) return;
          setHits([]);
          setNote(authErrorMessage(error));
        });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [clubSlug, query]);

  function goToThread(conversationId: string) {
    setPicked(null);
    setQuery("");
    setHits([]);
    if (home === "admin") {
      void navigate({ to: "/admin/messages", search: { conversation: conversationId } });
    } else {
      void navigate({
        to: "/me/messages/$conversationId",
        params: { conversationId },
      });
    }
  }

  function choose(trainer: ClubTrainerCard) {
    setNote("");
    setPicked(trainer);
    setLinkClub(askClub ? "" : (choices[0]?.slug ?? clubSlug));
  }

  function send() {
    if (!picked || choosing || !picked.canBind) return;
    const slug = askClub ? linkClub : (choices[0]?.slug ?? clubSlug);
    if (!slug) return;
    setChoosing(true);
    setNote("");
    void add({ data: { slug, trainerSlug: picked.slug } })
      .then((result) => goToThread(result.conversationId))
      .catch((error: unknown) => setNote(authErrorMessage(error)))
      .finally(() => setChoosing(false));
  }

  function openDialog() {
    if (!picked || choosing) return;
    setChoosing(true);
    setNote("");
    void openThread({ data: { trainerProfileSlug: picked.slug } })
      .then((result) => goToThread(result.conversationId))
      .catch((error: unknown) => setNote(authErrorMessage(error)))
      .finally(() => setChoosing(false));
  }

  return (
    <div className="club-trainer-pick">
      <input
        value={query}
        role="combobox"
        aria-expanded={hits.length > 0 || note !== ""}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label="Найти самостоятельного тренера"
        placeholder="Имя или ник"
        disabled={choosing}
        onChange={(event) => setQuery(event.target.value)}
      />
      {hits.length > 0 || note ? (
        <ul className="entity-menu" id={listId} role="listbox">
          {hits.map((trainer) => (
            <li key={trainer.id}>
              <button
                type="button"
                role="option"
                disabled={choosing}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => choose(trainer)}
              >
                <UserAvatar name={trainer.name} src={trainer.avatarPath} size={36} />
                <span className="club-trainer-pick__name">{trainer.name}</span>
                <span>{trainer.city || trainer.slug}</span>
              </button>
            </li>
          ))}
          {note && !picked ? (
            <li className="entity-menu__hint">
              <p>{note}</p>
            </li>
          ) : null}
        </ul>
      ) : null}
      <Dialog
        open={picked != null}
        onOpenChange={(open) => {
          if (!open && !choosing) setPicked(null);
        }}
      >
        <DialogContent className="session-picker-dialog" aria-describedby={undefined}>
          <style>{BIND_POPUP_CSS}</style>
          <DialogHeader className="session-picker__head">
            <DialogTitle>Привязать тренера</DialogTitle>
          </DialogHeader>
          <form
            className="session-confirm"
            onSubmit={(event) => {
              event.preventDefault();
              if (canBind) send();
              else openDialog();
            }}
          >
            {picked && canBind ? (
              <p>
                {`${picked.name} увидит карточку в диалоге. `}
                Если тренер согласится, он появится на странице выбранного клуба.
              </p>
            ) : picked ? (
              <p>{bindBlockReason(picked)}</p>
            ) : null}
            {askClub && canBind ? (
              <fieldset className="direct-link-clubs">
                <legend>К какому клубу привязать</legend>
                {choices.map((club) => (
                  <label key={club.slug}>
                    <input
                      type="radio"
                      name="bind-club"
                      value={club.slug}
                      checked={linkClub === club.slug}
                      onChange={() => setLinkClub(club.slug)}
                    />
                    <span>{club.name || club.slug}</span>
                  </label>
                ))}
              </fieldset>
            ) : canBind && choices[0]?.name ? (
              <p>{choices[0].name}</p>
            ) : null}
            {note && picked ? <p>{note}</p> : null}
            <div className="session-confirm__actions">
              {canBind ? (
                <button
                  type="submit"
                  className="session-picker__send"
                  disabled={choosing || (askClub && !linkClub)}
                >
                  {choosing ? "Отправка…" : "Отправить запрос"}
                </button>
              ) : null}
              <button
                type="button"
                className={canBind ? "session-confirm__back" : "session-picker__send"}
                disabled={choosing}
                onClick={() => openDialog()}
              >
                {choosing && !canBind ? "Открываем…" : "Открыть диалог"}
              </button>
              <button
                type="button"
                className="session-confirm__back"
                disabled={choosing}
                onClick={() => setPicked(null)}
              >
                Назад
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
