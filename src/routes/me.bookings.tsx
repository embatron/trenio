import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { SessionList } from "@/components/messages/session-list";
import { hasAnyRole } from "@/lib/auth/roles";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const meRoute = getRouteApi("/me");

export const Route = createFileRoute("/me/bookings")({
  head: () => ({
    meta: [{ title: "Мои записи · Я ищу тренера на trenio.by" }, NOINDEX_FOLLOW],
  }),
  component: MeBookingsPage,
});

function MeBookingsPage() {
  const { user } = meRoute.useRouteContext();
  const clubOnly = Boolean(user && hasAnyRole(user.roles, ["club"]) && !hasAnyRole(user.roles, ["trainer"]));
  if (clubOnly) return <SessionList heading="Записи в клуб" incomingOnly />;
  return <SessionList heading="Мои записи" tabs />;
}
