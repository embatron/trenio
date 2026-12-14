import { createFileRoute } from "@tanstack/react-router";

import { SessionList } from "@/components/messages/session-list";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/admin/bookings")({
  head: () => ({
    meta: [{ title: "Мои записи · кабинет администратора · Я ищу тренера на trenio.by" }, NOINDEX_FOLLOW],
  }),
  component: AdminBookingsPage,
});

function AdminBookingsPage() {
  return <SessionList heading="Мои записи" tabs />;
}
