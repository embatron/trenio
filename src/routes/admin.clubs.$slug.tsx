import { createFileRoute, notFound } from "@tanstack/react-router";

import { ClubEditor } from "@/routes/me.clubs.$slug";
import { getClubPulseFn } from "@/lib/clubs/pulse";
import { getOwnClubFn } from "@/lib/clubs/functions";
import { listClubTrainersFn } from "@/lib/clubs/trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/admin/clubs/$slug")({
  loader: async ({ params }) => {
    const club = await getOwnClubFn({ data: { slug: params.slug } });
    if (!club) throw notFound();
    const trainers = await listClubTrainersFn({ data: { slug: params.slug } });
    const pulse = await getClubPulseFn({ data: { slug: params.slug } });
    return { club, trainers, pulse };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.club.name ?? "Клуб"} · клуб · кабинет администратора · trenio.by` },
      NOINDEX_FOLLOW,
    ],
  }),
  component: AdminClubPage,
});

function AdminClubPage() {
  const { club, trainers, pulse } = Route.useLoaderData();
  return <ClubEditor club={club} trainers={trainers} pulse={pulse} />;
}
