import { createServerFn } from "@tanstack/react-start";

import { listHomeBlogTiles } from "@/lib/blog/service";

export type HomeBlogCard = {
  id: string;
  title: string;
  lead: string;
  author: string;
  photo: string;
  publishedAt: string;
  categorySlug: string;
  slug: string;
};

const PORTRAIT_MARK = "/brand/trenio-avatar-square.svg";

function homeBlogPortrait(trainerPhoto: string, accountAvatar: string) {
  const portrait = [trainerPhoto, accountAvatar].find((photo) => photo && photo !== PORTRAIT_MARK);
  return portrait ?? "";
}

export const listHomeBlogFn = createServerFn({ method: "GET" }).handler(async (): Promise<HomeBlogCard[]> => {
  const tiles = await listHomeBlogTiles();
  return tiles.map((tile) => ({
    id: tile.id,
    title: tile.title,
    lead: tile.lead,
    author: tile.authorNick,
    photo: homeBlogPortrait(tile.trainerPhoto, tile.authorAvatar),
    publishedAt: tile.publishedAt ?? "",
    categorySlug: tile.categorySlug,
    slug: tile.slug,
  }));
});
