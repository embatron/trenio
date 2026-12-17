import { getParentCategoryFeaturedImage } from "@/lib/catalog/sport-taxonomy";
import type { ClubRecord } from "./model";

export function clubCover(club: Pick<ClubRecord, "photos" | "sports">) {
  const photo = club.photos.find((item) => item.kind !== "video");
  return photo?.path || getParentCategoryFeaturedImage(club.sports[0]?.parentSlug ?? "") || "/og.png";
}
