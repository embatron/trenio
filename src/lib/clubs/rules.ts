import {
  BY_PHONE_COUNTRY_PREFIX,
  digitsOnly,
  normalizeBelarusMobile,
  storedBelarusPhone,
} from "@/lib/auth/phone";

/** A club page lists at most three public phones: Belarus mobiles and city numbers together. */
export const CLUB_PHONE_LIMIT = 3;

/** Public gallery. The first photo is the cover. A video is another item in the same list. */
export const CLUB_GALLERY_LIMIT = 30;

/** An uploaded gallery video, mp4 or webm. */
export const CLUB_VIDEO_MAX = 12 * 1024 * 1024;

/** Same length as a trainer document caption. */
export const CLUB_PHOTO_CAPTION_MAX = 80;

export type ClubPhoto = {
  path: string;
  caption: string;
  kind?: "video";
};

/** Photos in order, at most thirty. A blank path is skipped. The same file may repeat. */
export function clubGalleryPhotos(values: readonly unknown[] | null | undefined): ClubPhoto[] {
  const photos: ClubPhoto[] = [];
  for (const raw of values ?? []) {
    const photo = clubPhoto(raw);
    if (!photo) continue;
    photos.push(photo);
    if (photos.length === CLUB_GALLERY_LIMIT) break;
  }
  return photos;
}

function clubPhotoPath(value: string) {
  const path = value.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("..") || path.includes("\\")) return "";
  if (/[\u0000-\u001f\s"'<>]/.test(path)) return "";
  return path;
}

export function isClubVideo(item: Pick<ClubPhoto, "kind">) {
  return item.kind === "video";
}

function clubPhoto(raw: unknown): ClubPhoto | null {
  if (typeof raw === "string") {
    const path = clubPhotoPath(raw);
    return path ? clubPhotoItem(path, "") : null;
  }
  if (!raw || typeof raw !== "object" || !("path" in raw)) return null;
  const path = clubPhotoPath(String((raw as { path: unknown }).path ?? ""));
  if (!path) return null;
  const caption = "caption" in raw ? String((raw as { caption: unknown }).caption ?? "") : "";
  return clubPhotoItem(path, caption.trim().slice(0, CLUB_PHOTO_CAPTION_MAX));
}

function clubPhotoItem(path: string, caption: string): ClubPhoto {
  if (/\.(mp4|webm)$/i.test(path)) return { path, caption, kind: "video" };
  return { path, caption };
}

/** Geographic zones. 17 is Minsk and the Minsk region. The rest are the other oblasts. */
const CITY_ZONES = new Set(["15", "16", "17", "21", "22", "23"]);
const MOBILE_ZONES = new Set(["25", "29", "33", "44"]);

export type BelarusOperator = "a1" | "mts" | "life";

export const BELARUS_OPERATOR_LABEL: Record<BelarusOperator, string> = {
  a1: "A1",
  mts: "МТС",
  life: "life:)",
};

export type ClubContactKind = "phone" | "telegram" | "instagram" | "website" | "email";

export type PublicClubContact = {
  kind: ClubContactKind;
  value: string;
};

export type ClubContactDraft = {
  phones: readonly string[];
  website?: string;
  telegram?: string;
  instagram?: string;
  email?: string;
};

const EMPTY_PHONE = "+375";
const A1_29 = new Set(["1", "3", "6", "9"]);
const MTS_29 = new Set(["2", "5", "7", "8"]);

/**
 * Operator of a Belarus mobile from the national prefix.
 * 25 is life:). 33 and 29 with 2, 5, 7, 8 are MTS. 44 and 29 with 1, 3, 6, 9 are A1.
 * 294 stays null: that range is Diallog, and a transferred number keeps its old prefix.
 */
export function belarusMobileOperator(raw: string | null | undefined): BelarusOperator | null {
  const digits = normalizeBelarusMobile(raw ?? "");
  if (!digits) return null;
  const code = digits.slice(3, 5);
  const head = digits.charAt(5);
  if (code === "25") return "life";
  if (code === "33") return "mts";
  if (code === "44") return "a1";
  if (code === "29") {
    if (A1_29.has(head)) return "a1";
    if (MTS_29.has(head)) return "mts";
  }
  return null;
}

/** Up to nine national digits. `80…` becomes `375…`. Login SMS does not use this. */
function nationalDigits(raw: string): string {
  let digits = digitsOnly(raw);
  if (digits.startsWith("80")) digits = `375${digits.slice(2)}`;
  if (!digits.startsWith("375")) digits = `375${digits}`;
  return digits.slice(3, 12);
}

/**
 * Group a club phone while it is typed.
 * Mobiles and Minsk (`17`) are `+375 17 123-45-67`.
 * Other city zones are `+375 162 12-34-56`.
 */
export function constrainClubPhoneInput(raw: string): string {
  const national = nationalDigits(raw);
  if (!national) return BY_PHONE_COUNTRY_PREFIX;
  const zone = national.slice(0, 2);
  const cityCode = national.length >= 2 && zone !== "17" && CITY_ZONES.has(zone);
  const head = cityCode ? national.slice(0, 3) : national.slice(0, Math.min(2, national.length));
  const restAt = cityCode ? 3 : 2;
  const group = cityCode ? 2 : 3;
  const a = national.slice(restAt, restAt + group);
  const b = national.slice(restAt + group, restAt + group + 2);
  const c = national.slice(restAt + group + 2, restAt + group + 4);
  let formatted = `${BY_PHONE_COUNTRY_PREFIX} ${head}`;
  if (a) formatted += ` ${a}`;
  if (b) formatted += `-${b}`;
  if (c) formatted += `-${c}`;
  if (!cityCode && !MOBILE_ZONES.has(zone) && zone !== "17" && national.length >= 2) {
    return `${BY_PHONE_COUNTRY_PREFIX} ${national}`;
  }
  return formatted;
}

/**
 * Stored club phone. A mobile stays `+375 29 123-45-67`.
 * A city number is nine national digits in 15, 16, 17, 21, 22, or 23.
 * Minsk is `+375 17 123-45-67`. Other cities are `+375 162 12-34-56`.
 * Null when it is neither. SMS login still uses `storedBelarusPhone` alone.
 */
export function storedClubPhone(raw: string | null | undefined): string | null {
  const mobile = storedBelarusPhone(raw);
  if (mobile) return mobile;
  const national = nationalDigits(raw ?? "");
  if (national.length !== 9 || !CITY_ZONES.has(national.slice(0, 2))) return null;
  return constrainClubPhoneInput(`+375${national}`);
}

export type ClubPhoneMark = BelarusOperator | "city" | "handset";

/** Operator tile, the city landline, or the plain handset for Diallog. */
export function clubPhoneMark(raw: string | null | undefined): ClubPhoneMark | null {
  const stored = storedClubPhone(raw);
  if (!stored) return null;
  if (storedBelarusPhone(stored)) return belarusMobileOperator(stored) ?? "handset";
  return "city";
}

/** Stored `+375 …` phones, unique, at most three. Blank `+375` fields are skipped. */
export function collectClubPhones(values: readonly string[]): { phones: string[]; error: string | null } {
  const phones: string[] = [];
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === EMPTY_PHONE) continue;
    const stored = storedClubPhone(trimmed);
    if (!stored) {
      return {
        phones: [],
        error: "Укажите номер Беларуси: мобильный +375 25/29/33/44 или городской 15/16/17/21/22/23.",
      };
    }
    if (!phones.includes(stored)) phones.push(stored);
  }
  if (phones.length > CLUB_PHONE_LIMIT) {
    return { phones: [], error: "У клуба может быть не больше трёх телефонов." };
  }
  return { phones, error: null };
}

function httpsUrl(raw: string): { value: string; error: string | null } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { value: "", error: "Добавьте полную ссылку, начинающуюся с https://" };
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    return { value: "", error: "Ссылка должна начинаться с https://" };
  }
  return { value: url.toString(), error: null };
}

/**
 * The public contact set for a club: up to three mobiles or city numbers, then at most one
 * website, Telegram, Instagram, and email. Empty fields are left out.
 */
export function publicClubContacts(input: ClubContactDraft): {
  contacts: PublicClubContact[];
  error: string | null;
} {
  const phones = collectClubPhones(input.phones);
  if (phones.error) return { contacts: [], error: phones.error };
  const contacts: PublicClubContact[] = phones.phones.map((value) => ({ kind: "phone", value }));

  const website = input.website?.trim() ?? "";
  if (website) {
    const url = httpsUrl(website);
    if (url.error) return { contacts: [], error: url.error };
    contacts.push({ kind: "website", value: url.value });
  }

  const telegram = input.telegram?.trim() ?? "";
  if (telegram) {
    const handle = telegram.replace(/^@/, "");
    if (!/^(https:\/\/(t\.me|telegram\.me)\/)?[A-Za-z0-9_]{4,32}$/.test(handle)) {
      return { contacts: [], error: "Укажите Telegram как @имя или ссылку t.me/…" };
    }
    contacts.push({
      kind: "telegram",
      value: handle.startsWith("https://") ? handle : `https://t.me/${handle}`,
    });
  }

  const instagram = input.instagram?.trim() ?? "";
  if (instagram) {
    const url = httpsUrl(instagram);
    if (url.error) return { contacts: [], error: url.error };
    let host = "";
    try {
      host = new URL(url.value).hostname;
    } catch {
      host = "";
    }
    if (!/(^|\.)instagram\.com$/i.test(host)) {
      return { contacts: [], error: "Добавьте ссылку на профиль Instagram." };
    }
    contacts.push({ kind: "instagram", value: url.value });
  }

  const email = input.email?.trim() ?? "";
  if (email) {
    const value = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      return { contacts: [], error: "Введите корректный e-mail." };
    }
    contacts.push({ kind: "email", value });
  }

  if (contacts.length === 0) {
    return { contacts: [], error: "Добавьте публичный контакт." };
  }
  return { contacts, error: null };
}

export const CLUB_PROMOTION_LIMIT = 6;
export const CLUB_PASS_LIMIT = 32;
export const CLUB_QUESTION_LIMIT = 8;

export type ClubPromotion = {
  id: string;
  title: string;
  text: string;
  until: string;
  image: string;
};

export type ClubQuestion = {
  id: string;
  question: string;
  answer: string;
};

export type ClubPass = {
  id: string;
  title: string;
  price: string;
  period: string;
  note: string;
  /** Staff mark «Рекомендуем». The public plaque draws a pale star. */
  featured: boolean;
};

function offerText(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function offerId(value: unknown, fallback: string) {
  const raw = offerText(value, 40).toLowerCase().replace(/[^a-z0-9-]/g, "");
  return raw.length >= 8 ? raw : fallback;
}

/** A promotion picture belongs to this club and is a stored JPEG. */
export function clubPromotionImage(value: unknown, slug: string) {
  const path = typeof value === "string" ? value.trim() : "";
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return "";
  return new RegExp(`^/images/clubs/${slug}/promos/[a-f0-9]{12}\\.jpg$`).test(path) ? path : "";
}

/** Public promotions. Empty titles are dropped. At most six. */
export function clubPromotions(value: unknown, slug = ""): ClubPromotion[] {
  if (!Array.isArray(value)) return [];
  const rows: ClubPromotion[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const title = offerText(row.title, 80);
    if (!title) continue;
    const until = offerText(row.until, 10);
    rows.push({
      id: offerId(row.id, `promo-${rows.length + 1}`),
      title,
      text: offerText(row.text, 240),
      until: /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : "",
      image: clubPromotionImage(row.image, slug),
    });
    if (rows.length >= CLUB_PROMOTION_LIMIT) break;
  }
  return rows;
}

/** Public questions. An empty question or answer is dropped. At most eight. */
export function clubQuestions(value: unknown): ClubQuestion[] {
  if (!Array.isArray(value)) return [];
  const rows: ClubQuestion[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const question = offerText(row.question, 120);
    const answer = offerText(row.answer, 500);
    if (!question || !answer) continue;
    rows.push({
      id: offerId(row.id, `question-${rows.length + 1}`),
      question,
      answer,
    });
    if (rows.length >= CLUB_QUESTION_LIMIT) break;
  }
  return rows;
}

/** Public passes. Empty titles are dropped. At most 32. */
export function clubPasses(value: unknown): ClubPass[] {
  if (!Array.isArray(value)) return [];
  const rows: ClubPass[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const title = offerText(row.title, 80);
    if (!title) continue;
    rows.push({
      id: offerId(row.id, `pass-${rows.length + 1}`),
      title,
      price: offerText(row.price, 40),
      period: offerText(row.period, 40),
      note: offerText(row.note, 240),
      featured: row.featured === true,
    });
    if (rows.length >= CLUB_PASS_LIMIT) break;
  }
  return rows;
}
