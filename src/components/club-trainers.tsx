import { useState } from "react";

import { useNavigate } from "@tanstack/react-router";

import { CatalogTrainerCard, type CatalogTrainerCardData } from "@/components/catalog-trainer-card";
import { ClubPageMore } from "@/components/club-page-more";
import { UserAvatar } from "@/components/user-avatar";
import { authErrorMessage } from "@/lib/auth/errors";
import { trainerAffiliationLabel } from "@/lib/clubs/entity";
import {
  addClubTrainerFn,
  searchClubTrainersFn,
  type ClubTrainerCard,
} from "@/lib/clubs/trainers";
import { ensureConversationFn } from "@/lib/messages/functions";

export const CLUB_TRAINER_CSS = `
.club-trainer-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--layout-gap); margin: 0; padding: 0; list-style: none; }
.club-trainer-grid > .club-page-in { min-width: 0; }
@media (max-width: 960px) { .club-trainer-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 359px) { .club-trainer-grid { grid-template-columns: 1fr; } }
.club-trainer-edit { display: grid; gap: 12px; min-width: 0; padding: 4px 18px 16px; }
.club-trainer-edit h3 { margin: 8px 0 0; font-size: 15px; font-weight: var(--fw-title); }
.club-trainer-edit__find { display: flex; flex-wrap: wrap; gap: 8px; }
.club-trainer-edit__find input { flex: 1 1 180px; min-width: 0; }
.club-trainer-edit__list, .club-trainer-edit__hits { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.club-trainer-edit__row { display: flex; align-items: center; gap: 12px; min-width: 0; min-height: 56px; }
.club-trainer-edit__row strong, .club-trainer-edit__row small { overflow-wrap: anywhere; }
.club-trainer-edit__row span { min-width: 0; }
.club-trainer-edit__row strong { display: block; color: var(--dark); font-size: 15px; }
.club-trainer-edit__row small { display: block; color: var(--muted); font-size: 13px; }
.club-trainer-edit__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-left: auto; flex: 0 0 auto; }
.club-trainer-edit__row .cabinet-form__ghost, .club-trainer-edit__row .cabinet-form__submit { margin-left: 0; flex: 0 0 auto; min-height: 44px; }
.club-trainer-edit button { transition: transform 0.18s ease, background 0.18s ease, box-shadow 0.18s ease; }
.club-trainer-edit button:hover:not(:disabled) { transform: translateY(-1px); }
.club-trainer-edit button:active:not(:disabled) { transform: translateY(0) scale(0.98); }
.club-trainer-talk { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin-top: 10px; min-width: 0; position: relative; z-index: 2; }
.club-trainer-talk .contact-mini { width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; min-height: 44px; margin: 0; padding: 0 12px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; border-radius: 999px; font: inherit; font-size: 13px; font-weight: var(--fw-title); line-height: 1; text-decoration: none; white-space: nowrap; cursor: pointer; }
@media (max-width: 767px) {
  .club-trainer-grid .trainer-card__body { padding: 12px 8px 14px; }
  .club-trainer-talk .contact-mini { padding: 0 8px; gap: 4px; }
}
.club-trainer-talk .contact-mini--write { border: 1px solid var(--primary); background: #fff; color: var(--primary); }
.club-trainer-talk .contact-mini--write:hover, .club-trainer-talk .contact-mini--write:focus-visible { background: var(--primary); color: #fff; }
.club-trainer-talk .contact-mini--book { border: 0; background: var(--primary); color: #fff; }
.club-trainer-talk .contact-mini--book:hover, .club-trainer-talk .contact-mini--book:focus-visible { background: var(--primary-dark); color: #fff; }
.club-trainer-talk .contact-mini.is-quiet { background: #e6e8ee; color: var(--muted); border-color: transparent; }
.club-trainer-talk svg { width: 16px; height: 16px; flex: 0 0 auto; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
@media (max-width: 960px) {
  .club-trainer-talk svg { width: 14px; height: 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .club-trainer-edit button { transition: none; }
  .club-trainer-edit button:hover, .club-trainer-edit button:active { transform: none; }
}
`;

export function ClubTrainerList({
  trainers,
  clubSlug,
  clubTrusted,
  onOpen,
}: {
  trainers: CatalogTrainerCardData[];
  clubSlug: string;
  clubTrusted: boolean;
  onOpen?: (slug: string) => void;
}) {
  if (trainers.length === 0) return null;
  return (
    <section className="club-panel" id="club-trainers">
      <h2>Тренеры клуба</h2>
      <ClubPageMore
        items={trainers}
        className="club-trainer-grid"
        render={(trainer, _index, delay) => (
          <div key={trainer.slug} className="club-page-in" style={delay ? { animationDelay: delay } : undefined}>
            <CatalogTrainerCard
              trainer={trainer}
              countImpression={false}
              onOpen={onOpen}
              talk={{
                bookSlug: clubSlug,
                about: trainer.slug,
                locked: !clubTrusted,
                home: "club",
                keepForOwner: true,
              }}
            />
          </div>
        )}
      />
    </section>
  );
}

export function ClubTrainerEditor({
  slug,
  staff = false,
}: {
  slug: string;
  staff?: boolean;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<ClubTrainerCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function search() {
    const text = query.trim();
    if (text.length < 2) {
      setHits(null);
      setError("Введите хотя бы 2 буквы.");
      return;
    }
    setPending(true);
    setError(null);
    void searchClubTrainersFn({ data: { slug, query: text } })
      .then((rows) => setHits(rows))
      .catch((err: unknown) => setError(authErrorMessage(err)))
      .finally(() => setPending(false));
  }

  function goToThread(conversationId: string) {
    if (staff) {
      void navigate({ to: "/admin/messages", search: { conversation: conversationId } });
    } else {
      void navigate({ to: "/me/messages/$conversationId", params: { conversationId } });
    }
  }

  function add(trainer: ClubTrainerCard) {
    if (!trainer.canBind) return;
    setPending(true);
    setError(null);
    void addClubTrainerFn({ data: { slug, trainerSlug: trainer.slug } })
      .then((result) => {
        setHits((rows) => rows?.filter((row) => row.id !== trainer.id) ?? null);
        goToThread(result.conversationId);
      })
      .catch((err: unknown) => setError(authErrorMessage(err)))
      .finally(() => setPending(false));
  }

  function openDialog(trainer: ClubTrainerCard) {
    setPending(true);
    setError(null);
    void ensureConversationFn({ data: { trainerProfileSlug: trainer.slug } })
      .then((result) => goToThread(result.conversationId))
      .catch((err: unknown) => setError(authErrorMessage(err)))
      .finally(() => setPending(false));
  }

  return (
    <div className="club-trainer-edit">
      <div className="club-trainer-edit__find">
        <input
          value={query}
          placeholder="Имя или ник тренера"
          aria-label="Найти тренера"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              search();
            }
          }}
        />
        <button type="button" className="cabinet-form__submit" disabled={pending} onClick={search}>
          {pending ? "Ищем…" : "Найти"}
        </button>
      </div>
      {error ? <p className="cabinet-note">{error}</p> : null}
      {hits && hits.length === 0 ? <p className="cabinet-note">Никого не нашли.</p> : null}
      {hits && hits.length > 0 ? (
        <ul className="club-trainer-edit__hits">
          {hits.map((trainer) => (
            <li key={trainer.id} className="club-trainer-edit__row">
              <UserAvatar name={trainer.name} src={trainer.avatarPath} size={44} />
              <span>
                <strong>{trainer.name}</strong>
                <small>
                  {trainerAffiliationLabel(trainer.createdSource)}
                  {trainer.sports || trainer.headline || trainer.city
                    ? ` · ${trainer.sports || trainer.headline || trainer.city}`
                    : ""}
                </small>
                {trainer.bindBlock ? <small>{trainer.bindBlock}</small> : null}
              </span>
              <span className="club-trainer-edit__actions">
                {trainer.canBind ? (
                  <button
                    type="button"
                    className="cabinet-form__submit"
                    disabled={pending}
                    onClick={() => add(trainer)}
                  >
                    Предложить
                  </button>
                ) : null}
                <button
                  type="button"
                  className="cabinet-form__ghost"
                  disabled={pending}
                  onClick={() => openDialog(trainer)}
                >
                  Открыть диалог
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
