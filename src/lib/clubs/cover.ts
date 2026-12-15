import { getParentCategoryFeaturedImage } from "@/lib/catalog/sport-taxonomy";
import type { ClubRecord } from "./model";

export function clubCover(club: Pick<ClubRecord, "photos" | "sports">) {
  return club.photos[0]?.path || getParentCategoryFeaturedImage(club.sports[0]?.parentSlug ?? "") || "/og.png";
}
