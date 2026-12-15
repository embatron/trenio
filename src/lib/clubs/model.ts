import type { CatalogProfileStatus } from "@/db/schema/catalog-profiles";
import type { ClubBranchType } from "@/db/schema/club-branches";
import type { ContactPoint } from "@/db/schema/contact-points";
import type { TrainerSportRecord } from "@/db/schema/trainer-profiles";
import type { TrainerPlace } from "@/lib/geo/schemas";
import type { ClubPlan } from "./plan";
import type { ClubPass, ClubPhoto, ClubPromotion, ClubQuestion } from "./rules";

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
  /** Inclusive paid day. Empty on a public page, so the date stays in the cabinet. */
  promotionUntil: string | null;
  /** «Базовый» unless promotionUntil covers today in Europe/Minsk. */
  plan: ClubPlan;
  questions: ClubQuestion[];
  photos: ClubPhoto[];
  logoPath: string;
  createdSource: string;
  createdAt: string;
  updatedAt: string;
  contacts: ClubContact[];
  /** The owner has a confirmed mailbox or Belarus mobile. The write button stays quiet until this is true. */
  trusted?: boolean;
};

export type OwnClubRecord = ClubRecord & {
  membershipRole: "owner" | "manager" | "editor";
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
  archived: "Снят с публикации",
  declined: "Отклонён",
};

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
