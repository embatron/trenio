import { createFileRoute, notFound, Outlet, redirect } from "@tanstack/react-router";

import { getOwnClubFn } from "@/lib/clubs/functions";
import { listClubEditorTrainersFn } from "@/lib/clubs/trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/admin/clubs/$slug")({
  loader: async ({ params }) => {
    const club = await getOwnClubFn({ data: { slug: params.slug } });
    if (!club) throw notFound();
    if (club.slug !== params.slug) throw redirect({ to: "/admin/clubs/$slug", params: { slug: club.slug } });
    const trainers = await listClubEditorTrainersFn({ data: { slug: params.slug } });
    return { club, trainers };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.club.name ?? "Клуб"} · клуб · кабинет администратора · trenio.by` },
      NOINDEX_FOLLOW,
    ],
  }),
  component: () => <Outlet />,
});
