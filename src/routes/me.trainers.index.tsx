import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";

import { ClubOwnedTrainerTable } from "@/components/club-trainer-pages";
import { listClubOwnedTrainersFn } from "@/lib/clubs/owned-trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const meRoute = getRouteApi("/me");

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
        Карточки всех клубов этого аккаунта. Добавление и правка открываются внутри клуба.
      </p>
      {manageable.length > 0 ? (
        <div className="cabinet-form__actions">
          {manageable.map((club) => (
            <Link key={club.slug} className="cabinet-form__cta" to="/me/clubs/$slug/trainers/new" params={{ slug: club.slug }}>
              {manageable.length === 1 ? "Добавить тренера" : `Добавить в ${club.name}`}
            </Link>
          ))}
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
