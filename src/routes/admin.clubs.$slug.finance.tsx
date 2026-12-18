import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { ClubFinanceDesk } from "@/components/club-finance";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const parent = getRouteApi("/admin/clubs/$slug");

export const Route = createFileRoute("/admin/clubs/$slug/finance")({
  head: () => ({ meta: [{ title: "Бухгалтерия · клуб · кабинет администратора · trenio.by" }, NOINDEX_FOLLOW] }),
  component: AdminClubFinancePage,
});

function AdminClubFinancePage() {
  const { club } = parent.useLoaderData();
  return <ClubFinanceDesk club={club} staff />;
}
