import { createFileRoute, notFound, redirect } from "@tanstack/react-router";

import { getClubTrainerFn } from "@/lib/clubs/owned-trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/me/clubs/$slug/trainers/$trainerSlug")({
  loader: async ({ params }) => {
    try {
      const trainer = await getClubTrainerFn({ data: { slug: params.trainerSlug, clubSlug: params.slug } });
      if (trainer.clubSlug && trainer.clubSlug !== params.slug) throw notFound();
      throw redirect({
        to: "/me/trainers/$slug",
        params: { slug: trainer.slug },
      });
    } catch (error) {
      if (error instanceof Response) throw error;
      throw notFound();
    }
  },
  head: () => ({ meta: [NOINDEX_FOLLOW] }),
  component: () => null,
});
