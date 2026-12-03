import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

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

export const listHomeBlogFn = createServerFn({ method: "GET" })
  .validator(
    z
      .object({ exceptId: z.string().max(40).optional() })
      .optional()
      .transform((data) => ({ exceptId: data?.exceptId ?? "" })),
  )
  .handler(async ({ data }): Promise<HomeBlogCard[]> => {
  const tiles = await listHomeBlogTiles(data.exceptId);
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
