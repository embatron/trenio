import { useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";

import { UserAvatar } from "@/components/user-avatar";
import { authErrorMessage } from "@/lib/auth/errors";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import { addClubTrainerFn, searchClubTrainersFn, type ClubTrainerCard } from "@/lib/clubs/trainers";

/** Club asks an independent trainer. The trainer answers in the dialog. */
export function ClubTrainerBind({ clubSlug, home = "me" }: { clubSlug: string; home?: "me" | "admin" }) {
  const navigate = useNavigate();
  const search = useAuthServerFn(searchClubTrainersFn);
  const add = useAuthServerFn(addClubTrainerFn);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<ClubTrainerCard[]>([]);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const listId = useId();

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      setHits([]);
      setNote(text ? "Введите хотя бы 2 буквы." : "");
      return;
    }
    const timer = window.setTimeout(() => {
      setPending(true);
      void search({ data: { slug: clubSlug, query: text } })
        .then((rows) => {
          setHits(rows);
          setNote(rows.length === 0 ? "Такого самостоятельного тренера нет." : "");
        })
        .catch((error: unknown) => {
          setHits([]);
          setNote(authErrorMessage(error));
        })
        .finally(() => setPending(false));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [clubSlug, query, search]);

  function choose(trainer: ClubTrainerCard) {
    setPending(true);
    setNote("");
    void add({ data: { slug: clubSlug, trainerSlug: trainer.slug } })
      .then((result) => {
        setQuery("");
        setHits([]);
        if (home === "admin") {
          void navigate({ to: "/admin/messages", search: { conversation: result.conversationId } });
        } else {
          void navigate({ to: "/me/messages/$conversationId", params: { conversationId: result.conversationId } });
        }
      })
      .catch((error: unknown) => setNote(authErrorMessage(error)))
      .finally(() => setPending(false));
  }

  return (
    <div className="club-trainer-pick">
      <p className="cabinet-note">
        Найдите опубликованного самостоятельного тренера. После его подтверждения в сообщениях тренер будет привязан к аккаунту клуба. На страницу конкретного клуба его можно поставить отдельно.
      </p>
      <input
        value={query}
        role="combobox"
        aria-expanded={hits.length > 0 || note !== ""}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label="Найти самостоятельного тренера"
        placeholder="Имя или ник"
        disabled={pending}
        onChange={(event) => setQuery(event.target.value)}
      />
      {hits.length > 0 || note ? (
        <ul className="entity-menu" id={listId} role="listbox">
          {hits.map((trainer) => (
            <li key={trainer.id}>
              <button
                type="button"
                role="option"
                disabled={pending}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => choose(trainer)}
              >
                <UserAvatar name={trainer.name} src={trainer.avatarPath} size={36} />
                <span className="club-trainer-pick__name">{trainer.name}</span>
                <span>{trainer.city || trainer.slug}</span>
              </button>
            </li>
          ))}
          {note ? (
            <li className="entity-menu__hint">
              <p>{note}</p>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
