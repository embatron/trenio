import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { ClubTrainersDesk } from "@/components/club-trainers-desk";
import { uniqueOwnedTrainers } from "@/lib/clubs/owned-trainer-rows";
import { listClubDeskTrainersFn } from "@/lib/clubs/owned-trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const parent = getRouteApi("/admin/clubs/$slug");

export const Route = createFileRoute("/admin/clubs/$slug/trainers/")({
  loader: async ({ params }) => {
    const owned = uniqueOwnedTrainers(await listClubDeskTrainersFn({ data: { slug: params.slug } }));
    return { owned };
  },
  head: () => ({ meta: [{ title: "Тренеры клуба · кабинет администратора · trenio.by" }, NOINDEX_FOLLOW] }),
  component: AdminClubTrainersPage,
});

function AdminClubTrainersPage() {
  const { club } = parent.useLoaderData();
  const { owned } = Route.useLoaderData();
  return <ClubTrainersDesk slug={club.slug} owned={owned} writer="staff" staff />;
}
