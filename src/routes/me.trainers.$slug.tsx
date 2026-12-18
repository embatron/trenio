import { createFileRoute, notFound, redirect } from "@tanstack/react-router";

import { getClubTrainerFn } from "@/lib/clubs/owned-trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/me/trainers/$slug")({
  loader: async ({ params }) => {
    let trainer;
    try {
      trainer = await getClubTrainerFn({ data: { slug: params.slug } });
    } catch {
      throw notFound();
    }
    if (!trainer.clubSlug) throw notFound();
    throw redirect({
      to: "/me/clubs/$slug/trainers/$trainerSlug",
      params: { slug: trainer.clubSlug, trainerSlug: trainer.slug },
    });
  },
  head: () => ({ meta: [NOINDEX_FOLLOW] }),
  component: () => null,
});
