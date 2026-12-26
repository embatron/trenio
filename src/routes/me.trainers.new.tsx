import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { ClubAccountTrainerCreatePage } from "@/components/club-trainer-pages";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const meRoute = getRouteApi("/me");

export const Route = createFileRoute("/me/trainers/new")({
  head: () => ({ meta: [{ title: "Новый тренер · личный кабинет · trenio.by" }, NOINDEX_FOLLOW] }),
  component: NewAccountTrainerPage,
});

function NewAccountTrainerPage() {
  const { clubs } = meRoute.useLoaderData();
  const owned = clubs.filter((club) => club.membershipRole !== "editor");
  const clubSlug = owned[0]?.slug ?? "";
  return (
    <ClubAccountTrainerCreatePage
      clubSlug={clubSlug}
      clubs={owned.map((club) => ({ slug: club.slug, name: club.name }))}
    />
  );
}
