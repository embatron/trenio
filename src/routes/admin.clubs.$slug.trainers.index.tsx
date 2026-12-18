import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { ClubTrainersDesk } from "@/components/club-trainers-desk";
import { listClubOwnedTrainersFn } from "@/lib/clubs/owned-trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const parent = getRouteApi("/admin/clubs/$slug");

export const Route = createFileRoute("/admin/clubs/$slug/trainers/")({
  loader: async ({ params }) => {
    const owned = await listClubOwnedTrainersFn();
    return { owned: owned.filter((row) => row.clubSlug === params.slug) };
  },
  head: () => ({ meta: [{ title: "Тренеры · клуб · кабинет администратора · trenio.by" }, NOINDEX_FOLLOW] }),
  component: AdminClubTrainersPage,
});

function AdminClubTrainersPage() {
  const { club, trainers } = parent.useLoaderData();
  const { owned } = Route.useLoaderData();
  return <ClubTrainersDesk slug={club.slug} trainers={trainers} owned={owned} writer="staff" staff />;
}
