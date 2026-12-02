const PENDING_SIGNUP_EMAIL_RE = /^pending\.[0-9a-f-]{36}@users\.trenio\.invalid$/i;

/** Internal mailbox until a phone or Telegram signup saves a real address. */
export function pendingSignupEmail(userId: string): string {
  return `pending.${userId}@users.trenio.invalid`;
}

export function isPendingSignupEmail(email: string | null | undefined): boolean {
  return typeof email === "string" && PENDING_SIGNUP_EMAIL_RE.test(email.trim());
}

/** Addresses the product owns. A person cannot register or claim them. */
export function isReservedAccountEmail(email: string): boolean {
  const host = email.trim().toLowerCase().split("@")[1] ?? "";
  return host === "users.trenio.invalid" || host === "nick.trenio.by";
}

/** A phone login has no mailbox yet. The field stays empty. */
export function visibleAccountEmail(email: string | null | undefined): string {
  const value = email?.trim() ?? "";
  if (!value || isPendingSignupEmail(value) || isReservedAccountEmail(value)) return "";
  return value;
}

/**
 * A phone account still stores the placeholder. A real address typed by staff
 * replaces it and is confirmed. An empty field stays empty.
 */
export function staffMailboxForPhoneAccount(input: {
  accountEmail: string;
  typed: string;
}): { email: string; confirm: boolean } {
  if (!isPendingSignupEmail(input.accountEmail)) {
    return { email: visibleAccountEmail(input.accountEmail), confirm: false };
  }
  const typed = input.typed.trim().toLowerCase();
  if (!visibleAccountEmail(typed)) return { email: "", confirm: false };
  return { email: typed, confirm: true };
}
