import { createFileRoute } from "@tanstack/react-router";

import { ClubAccountBooks } from "@/components/club-finance";
import { getAdminFinanceFn } from "@/lib/admin/finance";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/admin/finance")({
  loader: () => getAdminFinanceFn(),
  head: () => ({
    meta: [
      { title: "Бухгалтерия · кабинет администратора · Я ищу тренера на trenio.by" },
      NOINDEX_FOLLOW,
    ],
  }),
  component: AdminFinancePage,
});

function AdminFinancePage() {
  const data = Route.useLoaderData();
  return <ClubAccountBooks accounts={data.accounts} staff />;
}
