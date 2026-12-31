import { createFileRoute, notFound } from "@tanstack/react-router";

import { ClubTrainerEditPage } from "@/components/club-trainer-pages";
import { getClubTrainerFn } from "@/lib/clubs/owned-trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/me/trainers/$slug/")({
  loader: async ({ params }) => {
    try {
      const trainer = await getClubTrainerFn({ data: { slug: params.slug } });
      return { trainer };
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
  component: EditOwnedTrainerPage,
});

function EditOwnedTrainerPage() {
  const { trainer } = Route.useLoaderData();
  return <ClubTrainerEditPage home="me" trainer={trainer} />;
}
