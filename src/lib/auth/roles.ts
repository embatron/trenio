import type { SignupIntent, UserRole } from "@/lib/auth/types";

/** Roles assignable during public registration. */
export const PUBLIC_SIGNUP_ROLES = ["user", "trainer", "club"] as const;
export type PublicSignupRole = (typeof PUBLIC_SIGNUP_ROLES)[number];

export const ALL_ROLES: UserRole[] = [
  "user",
  "trainer",
  "club",
  "admin",
  "superadmin",
];

/** Higher index = more privilege for guard checks. */
export const ROLE_RANK: Record<UserRole, number> = {
  user: 0,
  trainer: 1,
  club: 1,
  admin: 2,
  superadmin: 3,
};

export function signupRoleToIntent(role: PublicSignupRole): SignupIntent {
  switch (role) {
    case "user":
      return "client_signup";
    case "trainer":
      return "trainer_create";
    case "club":
      return "branch_create";
  }
}

export function hasRole(userRoles: readonly UserRole[], role: UserRole): boolean {
  return userRoles.includes(role);
}

export function hasAnyRole(userRoles: readonly UserRole[], roles: readonly UserRole[]): boolean {
  return roles.some((role) => userRoles.includes(role));
}

export function hasMinimumRole(userRoles: UserRole[], minimum: UserRole): boolean {
  const minRank = ROLE_RANK[minimum];
  return userRoles.some((role) => ROLE_RANK[role] >= minRank);
}

export function isStaff(userRoles: readonly UserRole[]): boolean {
  return hasAnyRole(userRoles, ["admin", "superadmin"]);
}

export function canAccessFinance(userRoles: UserRole[]): boolean {
  return hasRole(userRoles, "superadmin");
}

export function getPostLoginPath(roles: UserRole[]): string {
  if (isStaff(roles)) return "/admin";
  if (hasAnyRole(roles, ["trainer", "club"])) return "/me";
  return "/account";
}

export function getCabinetPath(roles: UserRole[]): "/admin" | "/me" | "/account" {
  if (isStaff(roles)) return "/admin";
  if (hasAnyRole(roles, ["trainer", "club"])) return "/me";
  return "/account";
}

function trainerQuery(searchStr: string): string {
  return new URLSearchParams(searchStr.replace(/^\?/, "")).get("trainer")?.trim().slice(0, 30) ?? "";
}

function aboutQuery(searchStr: string): string {
  return new URLSearchParams(searchStr.replace(/^\?/, "")).get("about")?.trim().slice(0, 30) ?? "";
}

function withAbout(path: string, searchStr: string): string {
  const about = aboutQuery(searchStr);
  if (!about || !path.includes("?")) return path;
  return `${path}&about=${encodeURIComponent(about)}`;
}

/** Trainer cabinet path that keeps the open thread and the `trainer` query. */
export function accountPathForTrainer(pathname: string, searchStr = ""): string {
  const conversation = pathname.match(/^\/account\/messages\/([0-9a-f-]{36})\/?$/i)?.[1];
  if (conversation) return `/me/messages/${conversation}`;
  if (pathname.startsWith("/account/messages")) {
    const trainer = trainerQuery(searchStr);
    return trainer ? withAbout(`/me/messages?trainer=${encodeURIComponent(trainer)}`, searchStr) : "/me/messages";
  }
  if (pathname.startsWith("/account/bookings")) return "/me/bookings";
  if (pathname.startsWith("/account/reviews")) return "/me/reviews";
  if (pathname.startsWith("/account/favorites")) return "/me/favorites";
  if (pathname.startsWith("/account/settings")) return "/me/settings";
  return "/me";
}

/** Staff messages screen for a thread that started on the client messages path. */
export function staffMessagesTarget(pathname: string, searchStr = ""): string {
  const conversation = pathname.match(/^\/account\/messages\/([0-9a-f-]{36})\/?$/i)?.[1];
  if (conversation) return `/admin/messages?conversation=${conversation}`;
  const trainer = trainerQuery(searchStr);
  return trainer ? withAbout(`/admin/messages?trainer=${encodeURIComponent(trainer)}`, searchStr) : "/admin/messages";
}

/**
 * Where a signed-in role opens a direct message.
 * Staff land on the conversations tab with this trainer, not on the admin overview.
 */
export function directMessageHref(roles: UserRole[], slug: string, about?: string): string {
  const trainer = encodeURIComponent(slug);
  const extra = about ? `&about=${encodeURIComponent(about)}` : "";
  if (hasAnyRole(roles, ["trainer", "club"])) return `/me/messages?trainer=${trainer}${extra}`;
  if (isStaff(roles)) return `/admin/messages?trainer=${trainer}${extra}`;
  return `/account/messages?trainer=${trainer}${extra}`;
}

/**
 * Null when this role may open the cabinet. Otherwise the path to send them to.
 * A staff member who is also a trainer may open `/me`. Everyone else stays in one cabinet.
 */
export function deniedCabinetTarget(
  area: "admin" | "me" | "account",
  roles: UserRole[],
  pathname = "",
  searchStr = "",
): string | null {
  if (area === "admin") {
    if (isStaff(roles)) return null;
    return hasAnyRole(roles, ["trainer", "club"]) ? "/me" : "/";
  }
  if (area === "me") {
    if (hasAnyRole(roles, ["trainer", "club"])) return null;
    return isStaff(roles) ? "/admin" : "/";
  }
  if (pathname.startsWith("/account/messages")) {
    if (hasAnyRole(roles, ["trainer", "club"])) return accountPathForTrainer(pathname, searchStr);
    if (isStaff(roles)) return staffMessagesTarget(pathname, searchStr);
  }
  if (pathname.startsWith("/account/bookings")) {
    if (hasAnyRole(roles, ["trainer", "club"])) return "/me/bookings";
    if (isStaff(roles)) return "/admin/bookings";
  }
  if (isStaff(roles)) return "/admin";
  if (hasAnyRole(roles, ["trainer", "club"])) return accountPathForTrainer(pathname, searchStr);
  return null;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  user: "Пользователь",
  trainer: "Тренер",
  club: "Клуб",
  admin: "Администратор",
  superadmin: "Суперадмин",
};
