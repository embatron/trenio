import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { ClubEditor } from "@/routes/me.clubs.$slug";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const parent = getRouteApi("/me/clubs/$slug");

export const Route = createFileRoute("/me/clubs/$slug/")({
  head: () => ({ meta: [NOINDEX_FOLLOW] }),
  component: ClubCardPage,
});

function ClubCardPage() {
  const { club, trainers } = parent.useLoaderData();
  return <ClubEditor club={club} trainers={trainers} />;
}
