import { Link } from "@tanstack/react-router";

import { ClubOwnedTrainerForm } from "@/components/club-owned-trainer-form";
import { EntityPulse } from "@/components/trainer-cabinet-pulse";
import type { TrainerCabinetPulse } from "@/lib/catalog/trainer-views";
import type { ClubOwnedTrainer, ClubTrainerDraft } from "@/lib/clubs/owned-trainers";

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
            <tr key={`${trainer.clubSlug}/${trainer.slug}`}>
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
      <p className="cabinet-note">Карточка этого клуба. Вход и имя клуба не меняются.</p>
      <div className="cabinet-form__actions">
        <Link className="cabinet-form__ghost" to={trainersTo(home)} params={{ slug }}>
          Все тренеры
        </Link>
      </div>
      <ClubOwnedTrainerForm home={home} clubs={[{ slug, name }]} />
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

export function ClubTrainerAddLink({ home, slug }: { home: Home; slug: string }) {
  return (
    <div className="cabinet-form__actions">
      <Link className="cabinet-form__cta" to={newTo(home)} params={{ slug }}>
        Добавить тренера
      </Link>
    </div>
  );
}
