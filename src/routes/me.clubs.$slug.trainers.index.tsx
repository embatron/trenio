import { createFileRoute, getRouteApi, useRouteContext } from "@tanstack/react-router";

import { ClubTrainersDesk } from "@/components/club-trainers-desk";
import { isStaff } from "@/lib/auth/roles";
import type { ClubWriter } from "@/lib/clubs/entity";
import { listClubOwnedTrainersFn } from "@/lib/clubs/owned-trainers";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const parent = getRouteApi("/me/clubs/$slug");

export const Route = createFileRoute("/me/clubs/$slug/trainers/")({
  loader: async ({ params }) => {
    const owned = await listClubOwnedTrainersFn();
    return { owned: owned.filter((row) => row.clubSlug === params.slug) };
  },
  head: () => ({ meta: [{ title: "Тренеры · клуб · trenio.by" }, NOINDEX_FOLLOW] }),
  component: ClubTrainersPage,
});

function ClubTrainersPage() {
  const { club, trainers } = parent.useLoaderData();
  const { owned } = Route.useLoaderData();
  const { user } = useRouteContext({ from: "__root__" });
  const writer: ClubWriter = user && isStaff(user.roles) ? "staff" : club.membershipRole;
  return (
    <ClubTrainersDesk
      slug={club.slug}
      trainers={trainers}
      owned={owned}
      writer={writer}
      staff={false}
    />
  );
}
