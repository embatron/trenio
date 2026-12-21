import { useEffect, useId, useState } from "react";

import { Link } from "@tanstack/react-router";

import { CabinetModal } from "@/components/cabinet";
import { ClubOwnedTrainerForm } from "@/components/club-owned-trainer-form";
import { EntityPulse } from "@/components/trainer-cabinet-pulse";
import { TrainerName } from "@/components/trainer-name";
import { UserAvatar } from "@/components/user-avatar";
import { authErrorMessage } from "@/lib/auth/errors";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import type { TrainerCabinetPulse } from "@/lib/catalog/trainer-views";
import type { ClubOwnedTrainer, ClubTrainerDraft } from "@/lib/clubs/owned-trainers";
import {
  addClubTrainerFn,
  searchClubTrainersFn,
  type ClubTrainerCard,
} from "@/lib/clubs/trainers";

type Home = "me" | "admin";

const STATUS_LABEL: Record<string, string> = {
  draft: "Не опубликована",
  published: "Опубликована",
  hidden: "Скрыта",
  archived: "Снята с публикации",
  declined: "Не опубликована",
};

function trainersTo(home: Home) {
  return home === "admin" ? "/admin/clubs/$slug/trainers" : "/me/clubs/$slug/trainers";
}

function editTo(home: Home) {
  return home === "admin"
    ? "/admin/clubs/$slug/trainers/$trainerSlug"
    : "/me/clubs/$slug/trainers/$trainerSlug";
}

function newTo(home: Home) {
  return home === "admin" ? "/admin/clubs/$slug/trainers/new" : "/me/clubs/$slug/trainers/new";
}

export function ClubOwnedTrainerTable({
  home,
  clubSlug,
  rows,
  showClub = false,
}: {
  home: Home;
  clubSlug?: string;
  rows: ClubOwnedTrainer[];
  showClub?: boolean;
}) {
  if (rows.length === 0) return null;
  return (
    <div className="cabinet-table-wrap">
      <table className="cabinet-table cabinet-table--club">
        <thead>
          <tr>
            <th>Тренер</th>
            {showClub ? <th>Клуб</th> : null}
            <th>Город</th>
            <th>Статус</th>
            <th>Действия</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((trainer) => (
            <tr key={trainer.slug}>
              <td data-label="Тренер">
                <strong>{trainer.name}</strong>
                <span className="cabinet-person__meta">{trainer.headline}</span>
              </td>
              {showClub ? <td data-label="Клуб">{trainer.clubName}</td> : null}
              <td data-label="Город">{trainer.city}</td>
              <td data-label="Статус">{STATUS_LABEL[trainer.status] ?? "Не опубликована"}</td>
              <td data-label="Действия">
                <Link
                  className="cabinet-form__ghost"
                  to={editTo(home)}
                  params={{ slug: clubSlug || trainer.clubSlug, trainerSlug: trainer.slug }}
                >
                  Карточка
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ClubTrainerCreatePage({
  home,
  slug,
  name,
}: {
  home: Home;
  slug: string;
  name: string;
}) {
  return (
    <section className="cabinet-card">
      <h2>Новый тренер</h2>
      <p className="cabinet-note">Одна карточка на все залы этого аккаунта. Вход и имя клуба не меняются.</p>
      <div className="cabinet-form__actions">
        <Link className="cabinet-form__ghost" to={trainersTo(home)} params={{ slug }}>
          Все тренеры
        </Link>
      </div>
      <ClubOwnedTrainerForm home={home} clubs={[{ slug, name }]} />
    </section>
  );
}

export function ClubAccountTrainerCreatePage() {
  return (
    <section className="cabinet-card">
      <h2>Новый тренер</h2>
      <p className="cabinet-note">Одна карточка на все залы этого аккаунта. Вход и имя клуба не меняются.</p>
      <div className="cabinet-form__actions">
        <Link className="cabinet-form__ghost" to="/me/trainers">
          Все тренеры
        </Link>
      </div>
      <ClubOwnedTrainerForm home="me" clubs={[]} />
    </section>
  );
}

export function ClubTrainerEditPage({
  home,
  trainer,
  pulse,
}: {
  home: Home;
  trainer: ClubTrainerDraft;
  pulse: TrainerCabinetPulse;
}) {
  return (
    <section className="cabinet-card">
      <h2>
        {trainer.firstName} {trainer.lastName}
      </h2>
      <EntityPulse views={pulse} />
      <div className="cabinet-form__actions">
        <Link className="cabinet-form__ghost" to={trainersTo(home)} params={{ slug: trainer.clubSlug }}>
          Все тренеры
        </Link>
        <Link className="cabinet-form__ghost" to="/trainers/$slug" params={{ slug: trainer.slug }} target="_blank">
          Открыть страницу
        </Link>
      </div>
      <ClubOwnedTrainerForm home={home} clubs={[{ slug: trainer.clubSlug, name: trainer.clubName }]} draft={trainer} />
    </section>
  );
}

export function ClubTrainerAddLink({
  home,
  slug,
  label = "Добавить тренера",
  compact = false,
}: {
  home: Home;
  slug: string;
  label?: string;
  compact?: boolean;
}) {
  const link = (
    <Link className={compact ? "cabinet-form__ghost" : "cabinet-form__cta"} to={newTo(home)} params={{ slug }}>
      {label}
    </Link>
  );
  if (compact) return link;
  return (
    <div className="cabinet-form__actions">
      {link}
    </div>
  );
}

export function ClubTrainerTags({
  slug,
  home,
  trainers,
  canEdit,
  staff,
  pickOpen,
  onPickOpen,
  onAdded,
}: {
  slug: string;
  home: Home;
  trainers: ClubTrainerCard[];
  canEdit: boolean;
  staff: boolean;
  pickOpen: boolean;
  onPickOpen: (open: boolean) => void;
  onAdded: (trainer: ClubTrainerCard) => void;
}) {
  const search = useAuthServerFn(searchClubTrainersFn);
  const add = useAuthServerFn(addClubTrainerFn);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<ClubTrainerCard[]>([]);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const listId = useId();

  useEffect(() => {
    if (!pickOpen) return;
    setQuery("");
    setHits([]);
    setNote("");
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onPickOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPickOpen, pickOpen]);

  useEffect(() => {
    if (!pickOpen) return;
    const text = query.trim();
    if (text.length < 2) {
      setHits([]);
      setNote(text ? "Введите хотя бы 2 буквы." : "");
      return;
    }
    const timer = window.setTimeout(() => {
      setPending(true);
      void search({ data: { slug, query: text } })
        .then((rows) => {
          setHits(rows);
          setNote(rows.length === 0 ? "Такого тренера нет." : "");
        })
        .catch((error: unknown) => {
          setHits([]);
          setNote(authErrorMessage(error));
        })
        .finally(() => setPending(false));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [pickOpen, query, search, slug]);

  function choose(trainer: ClubTrainerCard) {
    setPending(true);
    setNote("");
    void add({ data: { slug, trainerSlug: trainer.slug } })
      .then(() => {
        onAdded(trainer);
        setQuery("");
        setHits([]);
        onPickOpen(false);
      })
      .catch((error: unknown) => setNote(authErrorMessage(error)))
      .finally(() => setPending(false));
  }

  function openPick() {
    setQuery("");
    setHits([]);
    setNote("");
    onPickOpen(true);
  }

  return (
    <>
    <ul className="club-trainer-cards">
      {trainers.map((trainer) => {
        const face = (
          <>
            <UserAvatar name={trainer.name} src={trainer.avatarPath} size={48} />
            <TrainerName
              firstName={trainer.firstName}
              lastName={trainer.lastName}
              empty={trainer.name}
            />
          </>
        );
        return (
          <li key={trainer.id}>
            {canEdit && staff ? (
              <Link
                to="/admin/clubs/$slug/trainers/$trainerSlug"
                params={{ slug, trainerSlug: trainer.slug }}
              >
                {face}
              </Link>
            ) : canEdit ? (
              <Link to={editTo(home)} params={{ slug, trainerSlug: trainer.slug }}>
                {face}
              </Link>
            ) : (
              <span>{face}</span>
            )}
          </li>
        );
      })}
      {canEdit ? (
        <li className="club-trainer-cards__add">
          <button
            type="button"
            className="club-trainer-cards__plus"
            aria-label="Добавить тренера"
            onClick={openPick}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </li>
      ) : null}
    </ul>
    {pickOpen ? (
      <CabinetModal
        onClick={(event) => {
          if (event.target === event.currentTarget) onPickOpen(false);
        }}
      >
        <div
          className="club-trainer-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="club-trainer-dialog-title"
        >
          <button
            type="button"
            className="club-trainer-dialog__close"
            aria-label="Закрыть"
            onClick={() => onPickOpen(false)}
          >
            ×
          </button>
          <h2 id="club-trainer-dialog-title">Добавление тренера</h2>
          <div className="club-trainer-pick">
            <input
              value={query}
              autoFocus
              role="combobox"
              aria-expanded={hits.length > 0 || note !== ""}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-label="Найти тренера"
              placeholder="Имя или ник"
              disabled={pending}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (hits[0]) choose(hits[0]);
                }
              }}
            />
            {hits.length > 0 || note ? (
              <ul className="entity-menu" id={listId} role="listbox">
                {hits.map((trainer) => (
                  <li key={trainer.id}>
                    <button
                      type="button"
                      role="option"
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
        </div>
      </CabinetModal>
    ) : null}
    </>
  );
}
