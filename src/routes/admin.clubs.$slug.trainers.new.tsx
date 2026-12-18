import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { ClubTrainerCreatePage } from "@/components/club-trainer-pages";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const parent = getRouteApi("/admin/clubs/$slug");

export const Route = createFileRoute("/admin/clubs/$slug/trainers/new")({
  head: () => ({ meta: [{ title: "Новый тренер · клуб · кабинет администратора · trenio.by" }, NOINDEX_FOLLOW] }),
  component: AdminNewClubTrainerPage,
});

function AdminNewClubTrainerPage() {
  const { club } = parent.useLoaderData();
  return <ClubTrainerCreatePage home="admin" slug={club.slug} name={club.name} />;
}
