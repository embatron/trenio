import { createFileRoute, Link, notFound } from "@tanstack/react-router";

import { ClubOwnedTrainerForm } from "@/components/club-owned-trainer-form";
import { EntityPulse } from "@/components/trainer-cabinet-pulse";
import { getClubTrainerFn, getClubTrainerPulseFn } from "@/lib/clubs/owned-trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/me/trainers/$slug")({
  loader: async ({ params }) => {
    try {
      const trainer = await getClubTrainerFn({ data: { slug: params.slug } });
      const pulse = await getClubTrainerPulseFn({ data: { slug: params.slug } });
      return { trainer, pulse };
    } catch {
      throw notFound();
    }
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.trainer.firstName ?? "Тренер"} · мои тренеры · trenio.by` },
      NOINDEX_FOLLOW,
    ],
  }),
  component: ClubTrainerPage,
});

function ClubTrainerPage() {
  const { trainer, pulse } = Route.useLoaderData();
  return (
    <section className="cabinet-card">
      <h2>
        {trainer.firstName} {trainer.lastName}
      </h2>
      <EntityPulse views={pulse} />
      <div className="cabinet-form__actions">
        <Link className="cabinet-form__ghost" to="/me/trainers">
          Все тренеры
        </Link>
        <Link className="cabinet-form__ghost" to="/trainers/$slug" params={{ slug: trainer.slug }} target="_blank">
          Открыть страницу
        </Link>
      </div>
      <ClubOwnedTrainerForm clubs={[{ slug: trainer.clubSlug, name: trainer.clubName }]} draft={trainer} />
    </section>
  );
}
