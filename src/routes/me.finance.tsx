import { createFileRoute } from "@tanstack/react-router";

import { ClubAccountBooks } from "@/components/club-finance";
import { listOwnClubsFn } from "@/lib/clubs/functions";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/me/finance")({
  loader: () => listOwnClubsFn(),
  head: () => ({ meta: [{ title: "Бухгалтерия · личный кабинет · trenio.by" }, NOINDEX_FOLLOW] }),
  component: AccountFinancePage,
});

function AccountFinancePage() {
  const clubs = Route.useLoaderData();
  return (
    <ClubAccountBooks
      clubs={clubs.map((club) => ({
        slug: club.slug,
        name: club.name,
        city: club.city,
        address: club.address,
        promotionUntil: club.promotionUntil,
      }))}
      staff={false}
    />
  );
}
