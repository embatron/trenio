import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { ClubEditor } from "@/routes/me.clubs.$slug";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const parent = getRouteApi("/admin/clubs/$slug");

export const Route = createFileRoute("/admin/clubs/$slug/")({
  head: () => ({ meta: [NOINDEX_FOLLOW] }),
  component: AdminClubCardPage,
});

function AdminClubCardPage() {
  const { club, trainers } = parent.useLoaderData();
  return <ClubEditor club={club} trainers={trainers} />;
}
