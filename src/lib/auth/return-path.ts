import { accountPathForTrainer, getPostLoginPath, hasAnyRole, isStaff, staffMessagesTarget } from "@/lib/auth/roles";
import type { UserRole } from "@/lib/auth/types";

/** The session is gone. The person has to sign in again. */
export const AUTHORIZATION_REQUIRED = "Требуется авторизация.";

/** A client, without a trainer, club, or staff role. */
export function isPlainClient(roles: readonly UserRole[]): boolean {
  return !hasAnyRole(roles as UserRole[], ["trainer", "club", "admin", "superadmin"]);
}

/**
 * Where to open after a successful sign-in.
 * A plain client returns to the page they left. With nowhere to return, that is the catalog.
 * A trainer, club, or staff member keeps the cabinet. A message return stays on that dialog.
 * `browse` is the header link: it remembers the public page for a client and does not pull a trainer out of the cabinet.
 */
export function destinationAfterAuth(
  roles: readonly UserRole[],
  returnPath: unknown,
  browse = false,
): string {
  const back = safeReturnPath(returnPath);
  const page = back && !back.startsWith("/auth/") ? back : null;
  if (!isPlainClient(roles)) {
    if (browse) return getPostLoginPath(roles as UserRole[]);
    if (page) {
      const split = page.indexOf("?");
      const pathname = split === -1 ? page : page.slice(0, split);
      const search = split === -1 ? "" : page.slice(split);
      if (pathname.startsWith("/account/messages")) {
        if (hasAnyRole(roles as UserRole[], ["trainer", "club"])) return accountPathForTrainer(pathname, search);
        if (isStaff(roles as UserRole[])) return staffMessagesTarget(pathname, search);
      }
      return page;
    }
    return getPostLoginPath(roles as UserRole[]);
  }
  return page ?? "/";
}

/** Cabinet login keeps the open thread query, so «Написать» returns to that trainer. */
export function loginReturn(pathname: string, searchStr: string, fallback: string): string {
  const path = pathname.startsWith(fallback) ? pathname : fallback;
  const search = searchStr.startsWith("?") ? searchStr : "";
  const next = `${path}${search}`;
  return next.length > 200 ? path : next;
}

/** Login URL that returns to a same-site path after a successful sign-in. */
export function loginHref(returnPath?: string | null): string {
  const next = safeReturnPath(returnPath);
  if (!next || next.startsWith("/auth/")) return "/auth/login";
  return `/auth/login?redirect=${encodeURIComponent(next)}`;
}

/** Club page that framed a trainer embed, including the open `trainer` query. */
export function framedClubPath(hash = ""): string | null {
  if (typeof window === "undefined" || window.parent === window) return null;
  try {
    const parent = window.parent.location;
    if (!parent.pathname.startsWith("/clubs/")) return null;
    const path = `${parent.pathname}${parent.search}`;
    const mark = hash ? (hash.startsWith("#") ? hash : `#${hash}`) : "";
    return safeReturnPath(`${path}${mark}`) ?? safeReturnPath(path);
  } catch {
    return null;
  }
}

/** Page a guest should return to. A trainer embed returns the club page that opened it. */
export function guestPagePath(hash = ""): string {
  const framed = framedClubPath(hash);
  if (framed) return framed;
  if (typeof window === "undefined") return "/";
  const path = `${window.location.pathname}${window.location.search}`;
  const mark = hash ? (hash.startsWith("#") ? hash : `#${hash}`) : "";
  return safeReturnPath(`${path}${mark}`) ?? safeReturnPath(path) ?? "/";
}

/** Leave this window, or the club page around a trainer embed, for the login form. */
export function leaveForLogin(returnPath: string): void {
  if (typeof window === "undefined") return;
  const href = loginHref(returnPath);
  const top = window.top;
  if (top && top !== window) {
    top.location.assign(href);
    return;
  }
  window.location.assign(href);
}

/** Leave the current page for the login form. No-op on the server and on auth pages. */
export function redirectToLogin(): boolean {
  if (typeof window === "undefined") return false;
  if (window.location.pathname.startsWith("/auth/")) return false;
  const here = framedClubPath() ?? `${window.location.pathname}${window.location.search}`;
  if (here.startsWith("/auth/")) return false;
  leaveForLogin(here);
  return true;
}

/** Same-site path safe to use after login. Rejects protocol-relative and external URLs. */
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value === "/") return "/";
  if (value.length < 2 || value.length > 200) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (value.includes("\\") || value.includes("://") || value.includes("\0")) return null;
  return value;
}
