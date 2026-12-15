import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";

import { ClubOwnedTrainerForm } from "@/components/club-owned-trainer-form";
import { listClubOwnedTrainersFn } from "@/lib/clubs/owned-trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const meRoute = getRouteApi("/me");

const STATUS_LABEL: Record<string, string> = {
  draft: "Не опубликована",
  published: "Опубликована",
  hidden: "Скрыта",
  archived: "Снята с публикации",
  declined: "Не опубликована",
};

export const Route = createFileRoute("/me/trainers/")({
  loader: () => listClubOwnedTrainersFn(),
  head: () => ({ meta: [{ title: "Мои тренеры · личный кабинет · trenio.by" }, NOINDEX_FOLLOW] }),
  component: ClubTrainersPage,
});

function ClubTrainersPage() {
  const trainers = Route.useLoaderData();
  const { clubs } = meRoute.useLoaderData();
  const manageable = clubs.filter((club) => club.membershipRole !== "editor");
  return (
    <section className="cabinet-card">
      <h2>Мои тренеры</h2>
      <p className="cabinet-note">
        Тренеры клуба. Карточка такая же, как у тренера, который завёл её сам. Создаёт и ведёт её клуб, вход и имя клуба не меняются.
      </p>
      {trainers.length === 0 ? (
        <p className="cabinet-empty">Пока никого нет. Добавьте первого тренера вручную.</p>
      ) : (
        <div className="cabinet-table-wrap">
          <table className="cabinet-table">
            <thead>
              <tr>
                <th>Тренер</th>
                <th>Клуб</th>
                <th>Город</th>
                <th>Статус</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {trainers.map((trainer) => (
                <tr key={trainer.slug}>
                  <td>
                    <strong>{trainer.name}</strong>
                    <span className="cabinet-person__meta">{trainer.headline}</span>
                  </td>
                  <td>{trainer.clubName}</td>
                  <td>{trainer.city}</td>
                  <td>{STATUS_LABEL[trainer.status] ?? "Не опубликована"}</td>
                  <td>
                    <Link className="cabinet-form__ghost" to="/me/trainers/$slug" params={{ slug: trainer.slug }}>
                      Карточка
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {manageable.length > 0 ? (
        <div className="cabinet-section">
          <h3>Новый тренер</h3>
          <ClubOwnedTrainerForm clubs={manageable.map((club) => ({ slug: club.slug, name: club.name }))} />
        </div>
      ) : (
        <p className="cabinet-note">Добавлять тренеров может владелец клуба.</p>
      )}
    </section>
  );
}
