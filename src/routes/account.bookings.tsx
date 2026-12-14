import { createFileRoute } from "@tanstack/react-router";

import { SessionList } from "@/components/messages/session-list";

export const Route = createFileRoute("/account/bookings")({
  head: () => ({
    meta: [
      { title: "Мои записи · Я ищу тренера на trenio.by" },
      { name: "description", content: "Запросы времени тренировки и ответы тренера." },
      { name: "robots", content: "noindex,follow" },
    ],
  }),
  component: AccountBookingsPage,
});

function AccountBookingsPage() {
  return <SessionList heading="Мои записи" />;
}
