import { createFileRoute, getRouteApi, useRouteContext } from "@tanstack/react-router";

import { ClubFinanceDesk } from "@/components/club-finance";
import { isStaff } from "@/lib/auth/roles";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const parent = getRouteApi("/me/clubs/$slug");

export const Route = createFileRoute("/me/clubs/$slug/finance")({
  head: () => ({ meta: [{ title: "Бухгалтерия · клуб · trenio.by" }, NOINDEX_FOLLOW] }),
  component: ClubFinancePage,
});

function ClubFinancePage() {
  const { club } = parent.useLoaderData();
  const { user } = useRouteContext({ from: "__root__" });
  return <ClubFinanceDesk club={club} staff={Boolean(user && isStaff(user.roles))} />;
}
