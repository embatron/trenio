import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { hasAnyRole } from "@/lib/auth/roles";

export const Route = createFileRoute("/me/blog")({
  beforeLoad: ({ context }) => {
    if (!context.user || !hasAnyRole(context.user.roles, ["trainer", "club"])) {
      throw redirect({ to: "/me" });
    }
  },
  component: () => <Outlet />,
});
