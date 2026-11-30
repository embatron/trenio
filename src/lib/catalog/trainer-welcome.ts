import { storedBelarusPhone, validateBelarusMobile } from "@/lib/auth/phone";

/** The same invitation everywhere a trainer is asked to join. */
export const TRAINER_INVITE_LINE = "Скинь свой Instagram — профиль заполним мы.";

/** Instagram name from `@name`, `name`, or an instagram.com link. Null when it is not a handle. */
export function parseInstagramHandle(raw: string): string | null {
  let value = raw.trim();
  if (!value) return null;
  const fromUrl = value.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i);
  if (fromUrl) value = fromUrl[1];
  value = value.replace(/^@+/, "").split(/[/?#\s]/)[0] ?? "";
  if (!/^[A-Za-z0-9._]{1,30}$/.test(value)) return null;
  if (!/[A-Za-z0-9]/.test(value)) return null;
  return value;
}

/**
 * Instagram contact stored on the card.
 * An empty value clears the link. A profile URL or @handle becomes `https://www.instagram.com/{handle}`.
 * The account nick and the public slug stay as they are.
 */
export function canonicalInstagramUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return "";
  const handle = parseInstagramHandle(value);
  if (!handle) return null;
  return `https://www.instagram.com/${handle}`;
}

/** Telegram name from `@name`, `name`, or a t.me link. Null when it is not a public username. */
export function parseTelegramHandle(raw: string): string | null {
  let value = raw.trim();
  if (!value) return null;
  const fromUrl = value.match(/^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me)\/([A-Za-z0-9_]{5,32})\/?(?:[?#].*)?$/i);
  if (fromUrl) value = fromUrl[1];
  value = value.replace(/^@+/, "").split(/[/?#\s]/)[0] ?? "";
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(value)) return null;
  return value;
}

/**
 * Telegram contact stored on the card.
 * An empty value clears it. A profile URL or @name becomes `https://t.me/{name}`.
 * A different name drops the bot confirmation; the same name keeps it.
 */
export function canonicalTelegramUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return "";
  const handle = parseTelegramHandle(value);
  if (!handle) return null;
  return `https://t.me/${handle}`;
}

/** A Belarus mobile, or nothing when the field still holds only `+375`. */
export function optionalBelarusPhone(raw: string): { phone: string | null; error: string | null } {
  const digits = raw.replace(/\D/g, "");
  if (digits.length <= 3) return { phone: null, error: null };
  const error = validateBelarusMobile(raw);
  if (error) return { phone: null, error };
  const phone = storedBelarusPhone(raw);
  if (!phone) return { phone: null, error: "Укажите мобильный номер РБ: +375 25/29/33/44 …" };
  return { phone, error: null };
}
