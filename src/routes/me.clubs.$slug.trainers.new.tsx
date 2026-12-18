import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { ClubTrainerCreatePage } from "@/components/club-trainer-pages";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const parent = getRouteApi("/me/clubs/$slug");

export const Route = createFileRoute("/me/clubs/$slug/trainers/new")({
  head: () => ({ meta: [{ title: "Новый тренер · клуб · trenio.by" }, NOINDEX_FOLLOW] }),
  component: NewClubTrainerPage,
});

function NewClubTrainerPage() {
  const { club } = parent.useLoaderData();
  return <ClubTrainerCreatePage home="me" slug={club.slug} name={club.name} />;
}
