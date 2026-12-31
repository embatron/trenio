import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";

import { ClubOwnedTrainerTable } from "@/components/club-trainer-pages";
import { uniqueOwnedTrainers } from "@/lib/clubs/owned-trainer-rows";
import { listClubLinkedTrainersFn, listClubOwnedTrainersFn, listClubTrainerTableStatsFn } from "@/lib/clubs/owned-trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const meRoute = getRouteApi("/me");

export const Route = createFileRoute("/me/trainers/")({
  loader: async () => ({
    trainers: uniqueOwnedTrainers([
      ...(await listClubOwnedTrainersFn()),
      ...(await listClubLinkedTrainersFn()),
    ]).sort((left, right) => left.name.localeCompare(right.name, "ru")),
    stats: await listClubTrainerTableStatsFn(),
  }),
  head: () => ({ meta: [{ title: "Тренеры клуба · личный кабинет · trenio.by" }, NOINDEX_FOLLOW] }),
  component: ClubTrainersPage,
});

function ClubTrainersPage() {
  const { trainers, stats } = Route.useLoaderData();
  const { clubs } = meRoute.useLoaderData();
  const canAdd = clubs.some((club) => club.membershipRole !== "editor");
  return (
    <section className="cabinet-card cabinet-roster">
      <h2 className="club-list__title">
        <span>Тренеры клуба</span>
        {canAdd ? (
          <Link className="cabinet-form__submit" to="/me/trainers/new">
            Добавить тренера
          </Link>
        ) : null}
      </h2>
      {canAdd ? null : (
        <p className="cabinet-note">Добавлять тренеров может владелец клуба.</p>
      )}
      {trainers.length === 0 ? (
        <p className="cabinet-empty">Пока никого нет. Добавьте первого тренера.</p>
      ) : (
        <ClubOwnedTrainerTable home="me" rows={trainers} showClub stats={stats} />
      )}
    </section>
  );
}
