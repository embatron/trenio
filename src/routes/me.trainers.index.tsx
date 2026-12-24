import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";

import { ClubOwnedTrainerTable } from "@/components/club-trainer-pages";
import { uniqueOwnedTrainers } from "@/lib/clubs/owned-trainer-rows";
import { listClubLinkedTrainersFn, listClubOwnedTrainersFn } from "@/lib/clubs/owned-trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const meRoute = getRouteApi("/me");

export const Route = createFileRoute("/me/trainers/")({
  loader: async () => ({
    trainers: uniqueOwnedTrainers([
      ...(await listClubOwnedTrainersFn()),
      ...(await listClubLinkedTrainersFn()),
    ]).sort((left, right) => left.name.localeCompare(right.name, "ru")),
  }),
  head: () => ({ meta: [{ title: "Тренеры клуба · личный кабинет · trenio.by" }, NOINDEX_FOLLOW] }),
  component: ClubTrainersPage,
});

function ClubTrainersPage() {
  const { trainers } = Route.useLoaderData();
  const { clubs } = meRoute.useLoaderData();
  const canAdd = clubs.some((club) => club.membershipRole !== "editor");
  return (
    <section className="cabinet-card cabinet-roster">
      <h2>Тренеры клуба</h2>
      <p className="cabinet-note">
        Клуб создаёт карточку тренера сам. Самостоятельного тренера клуб привязывает к аккаунту после его подтверждения в сообщениях. На страницу конкретного клуба можно поставить и клубного, и самостоятельного тренера.
      </p>
      {canAdd ? (
        <div className="cabinet-form__actions">
          <Link className="cabinet-form__cta" to="/me/trainers/new">
            Добавить тренера
          </Link>
        </div>
      ) : (
        <p className="cabinet-note">Добавлять тренеров может владелец клуба.</p>
      )}
      {trainers.length === 0 ? (
        <p className="cabinet-empty">Пока никого нет. Добавьте первого тренера.</p>
      ) : (
        <ClubOwnedTrainerTable home="me" rows={trainers} showClub />
      )}
    </section>
  );
}
