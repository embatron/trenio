import type { ClubWriter } from "./entity";
import { clubMayWrite } from "./entity";

export type ClubWorkspaceHome = "me" | "admin";

export type ClubWorkspacePageId = "card" | "trainers" | "finance";

export type ClubCardSection = {
  id: string;
  label: string;
  group: string;
};

/** The three places of one club. The editor does not lead trainers. */
export function clubWorkspacePages(writer: ClubWriter): ClubWorkspacePageId[] {
  const pages: ClubWorkspacePageId[] = ["card"];
  if (clubMayWrite(writer, "trainers")) pages.push("trainers");
  pages.push("finance");
  return pages;
}

export const CLUB_WORKSPACE_LABEL: Record<ClubWorkspacePageId, string> = {
  card: "Клуб",
  trainers: "Тренеры клуба",
  finance: "Бухгалтерия",
};

/**
 * Jumps on the club card, in the same order as the form.
 * Groups stay together: the card, the legal face, then the blocks the paid date opens.
 */
export function clubCardSections(): ClubCardSection[] {
  return [
    { id: "club-publish", label: "Публикация", group: "Публикация" },
    { id: "club-name", label: "Название", group: "Карточка" },
    { id: "club-activity", label: "Что здесь проходит", group: "Карточка" },
    { id: "club-sports", label: "Направления", group: "Карточка" },
    { id: "club-about", label: "О клубе", group: "Карточка" },
    { id: "club-place", label: "Адрес и время", group: "Карточка" },
    { id: "club-passes", label: "Абонементы и цены", group: "Карточка" },
    { id: "club-photos", label: "Фото", group: "Карточка" },
    { id: "club-contacts", label: "Способы связи", group: "Карточка" },
    { id: "club-legal", label: "Юрлицо", group: "Юрлицо" },
    { id: "club-offers", label: "Акции", group: "Платные блоки" },
    { id: "club-questions", label: "Вопросы и ответы", group: "Платные блоки" },
    { id: "club-reviews", label: "Отзывы", group: "Отзывы" },
  ];
}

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
  return /^[a-z0-9-]{1,80}$/.test(slug) ? slug : "";
}

export function clubWorkspaceLeaf(pathname: string): ClubWorkspacePageId {
  const parts = pathname.split("/");
  if (parts.includes("trainers")) return "trainers";
  if (parts.includes("finance")) return "finance";
  return "card";
}
