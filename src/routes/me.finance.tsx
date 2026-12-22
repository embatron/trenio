import { createFileRoute } from "@tanstack/react-router";

import { ClubAccountBooks } from "@/components/club-finance";
import { getOwnFinanceFn } from "@/lib/clubs/finance";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/me/finance")({
  loader: () => getOwnFinanceFn(),
  head: () => ({ meta: [{ title: "Бухгалтерия · личный кабинет · trenio.by" }, NOINDEX_FOLLOW] }),
  component: AccountFinancePage,
});

function AccountFinancePage() {
  const data = Route.useLoaderData();
  return <ClubAccountBooks accounts={data.accounts} staff={false} />;
}
