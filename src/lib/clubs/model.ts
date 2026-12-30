import type { CatalogProfileStatus } from "@/db/schema/catalog-profiles";
import type { ClubBranchType } from "@/db/schema/club-branches";
import type { ContactPoint } from "@/db/schema/contact-points";
import type { TrainerSportRecord } from "@/db/schema/trainer-profiles";
import type { TrainerPlace } from "@/lib/geo/schemas";
import type { ClubPlan } from "./plan";
import type { ClubGroup, ClubPass, ClubPhoto, ClubPromotion, ClubQuestion } from "./rules";

export type ClubContact = {
  kind: ContactPoint["kind"];
  value: string;
  verified: boolean;
};

export type ClubRecord = {
  id: string;
  slug: string;
  status: CatalogProfileStatus;
  name: string;
  headline: string;
  alias: string;
  sheetLine: string;
  type: ClubBranchType;
  brandName: string;
  about: string;
  city: string;
  citySlug: string;
  district: string;
  address: string;
  addressLat: number | null;
  addressLng: number | null;
  geocodeStatus: string | null;
  places: TrainerPlace[];
  onlineOnly: boolean;
  sports: TrainerSportRecord[];
  audiences: Array<"adult" | "teen" | "kid">;
  formats: Array<"individual" | "group">;
  amenities: string[];
  hours: string;
  priceFrom: number | null;
  priceLabel: string;
  promotions: ClubPromotion[];
  passes: ClubPass[];
  /** Stored group rows. Empty means the public page still builds the program. */
  groups: ClubGroup[];
  /** Inclusive paid day of the owner account. Empty on a public page, so the date stays in the cabinet. */
  promotionUntil: string | null;
  /** «Базовый» unless the owner account date covers today in Europe/Minsk. */
  plan: ClubPlan;
  questions: ClubQuestion[];
  photos: ClubPhoto[];
  logoPath: string;
  createdSource: string;
  createdAt: string;
  updatedAt: string;
  contacts: ClubContact[];
  /** Confirmed when the owner confirmed a mailbox or a Belarus mobile. The write button stays quiet until this is true. */
  trusted?: boolean;
  /** Public like total. Members of the club are left out. */
  likeCount?: number;
  /** This viewer may open the card editor. */
  viewerCanEdit?: boolean;
  /** Staff editor path. A member uses the cabinet path. */
  viewerStaff?: boolean;
  /** An active member of this club. A member does not place a like. */
  viewerMember?: boolean;
};

export type OwnClubRecord = ClubRecord & {
  membershipRole: "owner" | "manager" | "editor";
  /** Owner account mailbox, shown as the club email placeholder when the card has none. */
  accountEmail?: string;
  /** Owner account phone, shown as the club phone placeholder when the card has none. */
  accountPhone?: string;
};

export const CLUB_TYPE_LABEL: Record<ClubBranchType, string> = {
  club: "Клуб",
  studio: "Студия",
  section: "Секция",
  gym: "Зал",
  school: "Школа",
  pool: "Бассейн",
  shared_space: "Общее пространство",
};

export const CLUB_STATUS_LABEL: Record<CatalogProfileStatus, string> = {
  draft: "Черновик",
  published: "Опубликован",
  hidden: "Скрыт",
  archived: "Черновик",
  declined: "Отклонён",
};

/** A club has no separate archived page. That stored value is a draft. */
export function clubCabinetStatus(status: CatalogProfileStatus): CatalogProfileStatus {
  return status === "archived" ? "draft" : status;
}

const TRANSLITERATION: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "i",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "c",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
};

export function normalizeClubPart(value: string) {
  return value.trim().toLocaleLowerCase("ru").replace(/\s+/g, " ");
}

export function clubSlugBase(name: string, city: string) {
  const source = `${normalizeClubPart(name)}-${normalizeClubPart(city)}`;
  const slug = [...source]
    .map((char) => TRANSLITERATION[char] ?? char)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
  return (slug || "club").slice(0, 60).replace(/-+$/g, "") || "club";
}

export function clubSlug(name: string, city: string, id: string) {
  return `${clubSlugBase(name, city)}-${id.replace(/-/g, "").slice(0, 8)}`;
}

/** Public handle length used by Instagram and the imported trainer nick. */
export const CLUB_NICK_MIN = 3;
export const CLUB_NICK_MAX = 30;
export const CLUB_NAME_MAX = 80;
export const CLUB_HEADLINE_MAX = 120;

/** The club nick is the public path. It is the club name, transliterated. */
export function clubNick(name: string) {
  const slug = [...normalizeClubPart(name)]
    .map((char) => TRANSLITERATION[char] ?? char)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
  const nick = (slug || "club").slice(0, CLUB_NICK_MAX).replace(/-+$/g, "") || "club";
  return nick.length >= CLUB_NICK_MIN ? nick : `${nick}club`.slice(0, CLUB_NICK_MAX);
}

/** A stored club path. Older slugs may be longer than a new nick. A new nick is checked by clubNickIssue. */
export const CLUB_PATH_SLUG = /^[a-z0-9][a-z0-9._-]{0,79}$/;

export function clubNickIssue(value: string) {
  const nick = value.trim().toLowerCase();
  if (!nick) return "Укажите ник.";
  if (/[^a-z0-9._-]/.test(nick)) return "Ник — латиница, цифры, дефис, подчёркивание и точка.";
  if (nick.length < CLUB_NICK_MIN || nick.length > CLUB_NICK_MAX) {
    return "Ник — от 3 до 30 символов.";
  }
  if (!/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(nick)) {
    return "Ник — латиница, цифры, дефис, подчёркивание и точка.";
  }
  if (nick === "new") return "Этот ник нельзя использовать.";
  return null;
}

/** An unsaved club card. The cabinet editor uses it until the first save creates the draft. */
export function emptyClubDraft(): OwnClubRecord {
  return {
    id: "",
    slug: "",
    status: "draft",
    name: "",
    headline: "",
    alias: "",
    sheetLine: "",
    type: "club",
    brandName: "",
    about: "",
    city: "",
    citySlug: "",
    district: "",
    address: "",
    addressLat: null,
    addressLng: null,
    geocodeStatus: null,
    places: [],
    onlineOnly: false,
    sports: [],
    audiences: [],
    formats: [],
    amenities: [],
    hours: "",
    priceFrom: null,
    priceLabel: "разовое занятие",
    promotions: [],
    passes: [],
    groups: [],
    promotionUntil: null,
    plan: "base",
    questions: [],
    photos: [],
    logoPath: "",
    createdSource: "self",
    createdAt: "",
    updatedAt: "",
    contacts: [],
    membershipRole: "owner",
    trusted: false,
    accountEmail: "",
    accountPhone: "",
  };
}

/** Same club name at another address, or a copy: the nick takes the city and the street. */
export function clubNickFromPlace(name: string, city: string, address: string) {
  const base = clubNick(name);
  const place = clubNick([city, address].map((part) => part.trim()).filter(Boolean).join(" "));
  if (!place || place === base) return base;
  const room = Math.max(CLUB_NICK_MIN, CLUB_NICK_MAX - place.length - 1);
  const head = base.slice(0, room).replace(/-+$/g, "") || "club";
  return `${head}-${place}`.slice(0, CLUB_NICK_MAX).replace(/-+$/g, "") || base;
}

/** A taken copy nick keeps the stem and adds a 6-character hash. */
export function clubNickWithHash(nick: string, hash: string) {
  const suffix = hash
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 6);
  const stem = nick.trim().toLowerCase() || "club";
  if (suffix.length < 6) return stem.slice(0, CLUB_NICK_MAX);
  const room = CLUB_NICK_MAX - suffix.length - 1;
  const head = stem.slice(0, room).replace(/[-._]+$/g, "") || "club";
  return `${head}-${suffix}`;
}

export function clubRequiredIssues(input: {
  name: string;
  city: string;
  address: string;
  onlineOnly: boolean;
  sports: readonly unknown[];
  contacts: readonly unknown[];
}) {
  const issues: string[] = [];
  if (input.name.trim().length < 2) issues.push("Укажите название клуба.");
  if (input.name.trim().length > CLUB_NAME_MAX) {
    issues.push("Название клуба — не длиннее 80 символов.");
  }
  if (!input.city.trim()) issues.push("Выберите город.");
  if (!input.onlineOnly && !input.address.trim()) issues.push("Укажите адрес клуба.");
  if (input.sports.length === 0) issues.push("Выберите хотя бы одно направление.");
  if (input.contacts.length === 0) issues.push("Добавьте публичный контакт.");
  return issues;
}

export function canOwnerPublishClub(input: { contacts: ClubContact[] }) {
  return input.contacts.some((contact) => contact.verified);
}

/** Staff alone set declined, and the owner cannot leave that status. */
export function ownerMayChangeClubStatus(current: string) {
  return current !== "declined";
}

export function isPublishedClub(input: { status: string }) {
  return input.status === "published";
}
