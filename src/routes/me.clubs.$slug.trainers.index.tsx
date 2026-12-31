import { createFileRoute, getRouteApi, useRouteContext } from "@tanstack/react-router";

import { ClubTrainersDesk } from "@/components/club-trainers-desk";
import { isStaff } from "@/lib/auth/roles";
import type { ClubWriter } from "@/lib/clubs/entity";
import { listClubDeskTrainersFn, listClubTrainerTableStatsFn } from "@/lib/clubs/owned-trainers";
import { uniqueOwnedTrainers } from "@/lib/clubs/owned-trainer-rows";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const parent = getRouteApi("/me/clubs/$slug");

export const Route = createFileRoute("/me/clubs/$slug/trainers/")({
  loader: async ({ params }) => {
    const owned = uniqueOwnedTrainers(await listClubDeskTrainersFn({ data: { slug: params.slug } }));
    return { owned, stats: await listClubTrainerTableStatsFn() };
  },
  head: () => ({ meta: [{ title: "Тренеры клуба · личный кабинет · trenio.by" }, NOINDEX_FOLLOW] }),
  component: ClubTrainersPage,
});

function ClubTrainersPage() {
  const { club } = parent.useLoaderData();
  const { owned, stats } = Route.useLoaderData();
  const { user } = useRouteContext({ from: "__root__" });
  const writer: ClubWriter = user && isStaff(user.roles) ? "staff" : club.membershipRole;
  return (
    <ClubTrainersDesk
      slug={club.slug}
      owned={owned}
      writer={writer}
      staff={false}
      stats={stats}
    />
  );
}
