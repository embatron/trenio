import { createFileRoute, notFound } from "@tanstack/react-router";

import { ClubTrainerEditPage } from "@/components/club-trainer-pages";
import { getClubTrainerFn, getClubTrainerPulseFn } from "@/lib/clubs/owned-trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/admin/clubs/$slug/trainers/$trainerSlug")({
  loader: async ({ params }) => {
    try {
      const trainer = await getClubTrainerFn({ data: { slug: params.trainerSlug, clubSlug: params.slug } });
      if (trainer.clubSlug !== params.slug) throw notFound();
      const pulse = await getClubTrainerPulseFn({ data: { slug: params.trainerSlug } });
      return { trainer, pulse };
    } catch (error) {
      if (error instanceof Response) throw error;
      throw notFound();
    }
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.trainer.firstName ?? "Тренер"} · тренеры клуба · trenio.by` },
      NOINDEX_FOLLOW,
    ],
  }),
  component: AdminEditClubTrainerPage,
});

function AdminEditClubTrainerPage() {
  const { trainer, pulse } = Route.useLoaderData();
  return <ClubTrainerEditPage home="admin" trainer={trainer} pulse={pulse} />;
}
