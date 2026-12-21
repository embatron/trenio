import { getParentCategoryFeaturedImage } from "@/lib/catalog/sport-taxonomy";
import type { ClubRecord } from "./model";

/** Square Trenio mark. Shown when a club has no logo of its own. */
export const DEFAULT_CLUB_LOGO = "/brand/trenio-avatar-square.svg";

export function clubCover(club: Pick<ClubRecord, "photos" | "sports">) {
  const photo = club.photos.find((item) => item.kind !== "video");
  return photo?.path || getParentCategoryFeaturedImage(club.sports[0]?.parentSlug ?? "") || "/og.png";
}

export function clubLogoSrc(logoPath: string | null | undefined) {
  const path = logoPath?.trim() ?? "";
  return path || DEFAULT_CLUB_LOGO;
}
