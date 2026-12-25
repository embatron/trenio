import { CLUB_PATH_SLUG } from "./model";

export type ClubWorkspaceHome = "me" | "admin";

export type ClubWorkspacePageId = "card" | "trainers" | "finance";

/** The open club is the card. Trainers stay off this menu. Books are the account page. */
export function clubWorkspacePages(): ClubWorkspacePageId[] {
  return ["card"];
}

/** Every club in the open clubs menu, each with its name and address. */
export function clubMenuPages(
  clubs: Array<{ slug: string; name: string; city: string; address: string }>,
  home: ClubWorkspaceHome,
) {
  return clubs.map((club) => {
    const face = clubOpenFace(club);
    return {
      id: club.slug,
      label: face.name,
      detail: face.place,
      to: home === "admin" ? ("/admin/clubs/$slug" as const) : ("/me/clubs/$slug" as const),
      params: { slug: club.slug },
    };
  });
}

/** Name and place of the club that is open, so two copies can be told apart. */
export function clubOpenFace(club: { name: string; city: string; address: string }) {
  const place = [club.city, club.address]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");
  return { name: club.name.trim() || "Клуб", place };
}

export const CLUB_WORKSPACE_LABEL: Record<ClubWorkspacePageId, string> = {
  card: "Клуб",
  trainers: "Тренеры клуба",
  finance: "Бухгалтерия",
};

export function clubWorkspacePath(
  home: ClubWorkspaceHome,
  page: ClubWorkspacePageId,
):
  | "/me/clubs/$slug"
  | "/me/clubs/$slug/trainers"
  | "/me/clubs/$slug/finance"
  | "/admin/clubs/$slug"
  | "/admin/clubs/$slug/trainers"
  | "/admin/clubs/$slug/finance" {
  if (home === "admin") {
    if (page === "trainers") return "/admin/clubs/$slug/trainers";
    if (page === "finance") return "/admin/clubs/$slug/finance";
    return "/admin/clubs/$slug";
  }
  if (page === "trainers") return "/me/clubs/$slug/trainers";
  if (page === "finance") return "/me/clubs/$slug/finance";
  return "/me/clubs/$slug";
}

/** The open club, when the path is that club and not the club list. */
export function clubSlugFromPath(pathname: string, root: "/me/clubs" | "/admin/clubs"): string {
  if (pathname === root || pathname === `${root}/`) return "";
  if (!pathname.startsWith(`${root}/`)) return "";
  const slug = pathname.slice(root.length + 1).split("/")[0] ?? "";
  if (slug === "new") return "";
  return CLUB_PATH_SLUG.test(slug) ? slug : "";
}

export function clubWorkspaceLeaf(pathname: string): ClubWorkspacePageId {
  const parts = pathname.split("/");
  if (parts.includes("trainers")) return "trainers";
  if (parts.includes("finance")) return "finance";
  return "card";
}
