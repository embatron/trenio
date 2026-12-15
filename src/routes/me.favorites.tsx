import { createFileRoute, getRouteApi, useRouteContext } from "@tanstack/react-router";

import { FavoriteCards } from "@/components/favorite-cards";
import { useOptionalFavorites } from "@/components/favorites-store";
import { FavoriteCardSkeletons } from "@/components/shimmer-photo";

const meRoute = getRouteApi("/me");

export const Route = createFileRoute("/me/favorites")({
  head: () => ({
    meta: [
      { title: "Избранное · Я ищу тренера на trenio.by" },
      { name: "description", content: "Сохранённые карточки тренеров." },
      { name: "robots", content: "noindex,follow" },
    ],
  }),
  component: MeFavoritesPage,
});

function MeFavoritesPage() {
  const { ratings, prices } = meRoute.useLoaderData();
  const favorites = useOptionalFavorites();
  const { favoriteKeys } = useRouteContext({ from: "__root__" });
  const ready = favorites ? favorites.ready : favoriteKeys !== null;
  const keys = favorites?.ready ? favorites.keys : (favoriteKeys ?? []);
  if (!ready) {
    return (
      <article className="cabinet-card">
        <h2>Избранное</h2>
        <FavoriteCardSkeletons />
      </article>
    );
  }
  return <FavoriteCards keys={keys} ratings={ratings} prices={prices} />;
}
