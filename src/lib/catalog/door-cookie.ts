import { createHmac, timingSafeEqual } from "node:crypto";

/** Signs the short-link cookies. The value stays the slug or the profile id. */
function doorPepper(): string | null {
  const secret = process.env.SESSION_SECRET ?? "";
  return secret.length >= 32 ? secret : null;
}

function doorMac(value: string, secret: string) {
  return createHmac("sha256", secret).update(`trenio.door.${value}`).digest("base64url").slice(0, 32);
}

export function sealDoorCookie(value: string) {
  const secret = doorPepper();
  if (!secret) return value;
  return `${value}.${doorMac(value, secret)}`;
}

/** The slug or profile id from a cookie this server set. A bare slug is refused. */
export function openDoorCookie(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const secret = doorPepper();
  const dot = raw.lastIndexOf(".");
  if (!secret || dot <= 0) return null;
  const value = raw.slice(0, dot);
  const mac = raw.slice(dot + 1);
  const expected = doorMac(value, secret);
  if (mac.length !== expected.length) return null;
  if (!timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  return value;
}
