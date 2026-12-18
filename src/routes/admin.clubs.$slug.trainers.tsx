import { createFileRoute, Outlet } from "@tanstack/react-router";

import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/admin/clubs/$slug/trainers")({
  head: () => ({ meta: [NOINDEX_FOLLOW] }),
  component: () => <Outlet />,
});
