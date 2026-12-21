import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/me/clubs/$slug/finance")({
  beforeLoad: () => {
    throw redirect({ to: "/me/finance" });
  },
});
