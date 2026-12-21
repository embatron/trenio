import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/clubs/$slug/finance")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/finance" });
  },
});
