import { createFileRoute } from "@tanstack/react-router";

import { SessionList } from "@/components/messages/session-list";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/me/bookings")({
  head: () => ({
    meta: [{ title: "Мои записи · Я ищу тренера на trenio.by" }, NOINDEX_FOLLOW],
  }),
  component: MeBookingsPage,
});

function MeBookingsPage() {
  return <SessionList heading="Мои записи" tabs />;
}
