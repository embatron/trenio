export type TrainerAudience = "adult" | "teen" | "kid";
export const TRAINER_FORMAT_IDS = ["individual", "group", "online", "offline"] as const;
export type TrainerFormat = (typeof TRAINER_FORMAT_IDS)[number];
export const MAX_TRAINER_FORMATS = TRAINER_FORMAT_IDS.length;

export const TRAINER_FORMAT_OPTIONS: Array<{ id: TrainerFormat; label: string }> = [
  { id: "individual", label: "Индивидуально" },
  { id: "group", label: "В группе" },
  { id: "online", label: "Онлайн" },
  { id: "offline", label: "Офлайн" },
];

export function isTrainerFormat(value: unknown): value is TrainerFormat {
  return typeof value === "string" && (TRAINER_FORMAT_IDS as readonly string[]).includes(value);
}

/** Search-row choices. Online and offline stay on the card and in catalog filters. */
export const CATALOG_SEARCH_FORMAT_IDS = ["individual", "group"] as const;
export type CatalogSearchFormatId = (typeof CATALOG_SEARCH_FORMAT_IDS)[number];

export function catalogSearchFormat(value: unknown): CatalogSearchFormatId {
  return value === "group" ? "group" : "individual";
}

export const TRAINER_AUDIENCE_OPTIONS: Array<{ id: TrainerAudience; label: string }> = [
  { id: "adult", label: "Взрослые" },
  { id: "kid", label: "Дети" },
  { id: "teen", label: "Подростки" },
];

/** «Для ребёнка» on the homepage and in the catalog filters. Both ages, one chip. */
export const CHILD_FILTER_AUDIENCES = ["kid", "teen"] as const satisfies readonly TrainerAudience[];

export type PublishedSport = {
  slug: string;
  parentSlug: string;
  label: string;
};

export type PublishedTrainer = {
  slug: string;
  name: string;
  firstName: string;
  lastName: string;
  photo: string;
  city: { slug: string; label: string };
  sports: PublishedSport[];
  primarySport: PublishedSport;
  bio: string;
  /** Line above the name. Empty until the sport formula or a person fills it. */
  headline?: string;
  audiences: TrainerAudience[];
  formats: TrainerFormat[];
  phone: string;
  instagram: string;
  telegram: string;
  email: string;
  experience: number;
  /** Price of one session, BYN. Two or three digits. */
  priceFrom: number;
  district: string;
  /** Filled card fields, 0–10. Present on a row loaded for the catalog. */
  cardFilled?: number;
  /** Filled contacts, 0–4. Present on a row loaded for the catalog. */
  contactsFilled?: number;
  /** ISO timestamps. Present on a row loaded from the database. */
  createdAt?: string;
  updatedAt?: string;
  /** The owner confirmed a mailbox or a mobile, and staff verification is on. */
  trusted?: boolean;
  /** `branch_created` is a club trainer. Any other source stays self-made. */
  createdSource?: string;
};

export const PUBLISHED_TRAINERS: PublishedTrainer[] = [];

export function getPublishedTrainer(slug: string): PublishedTrainer | undefined {
  return PUBLISHED_TRAINERS.find((trainer) => trainer.slug === slug);
}

export function trainersMatchingCategory(trainers: readonly PublishedTrainer[], categorySlug: string): PublishedTrainer[] {
  return trainers.filter((trainer) =>
    trainer.sports.some((sport) => sport.slug === categorySlug || sport.parentSlug === categorySlug),
  );
}

/** The sport crumb. The first sport stays, unless this visit names another sport on the card. */
export function trainerBreadcrumbSport(
  trainer: Pick<PublishedTrainer, "primarySport" | "sports">,
  fromSlug: string | null | undefined,
): PublishedSport {
  const requested = fromSlug?.trim() ?? "";
  if (!requested) return trainer.primarySport;
  return trainer.sports.find((sport) => sport.slug === requested) ?? trainer.primarySport;
}

/** Category pages this card appears on: each sport and its parent direction. */
export function trainerCategorySlugs(trainer: Pick<PublishedTrainer, "sports">): string[] {
  const slugs = new Set<string>();
  for (const sport of trainer.sports) {
    if (sport.slug) slugs.add(sport.slug);
    if (sport.parentSlug) slugs.add(sport.parentSlug);
  }
  return [...slugs];
}

const SIMILAR_TRAINER_LIMIT = 6;

function hasListedSport(trainer: Pick<PublishedTrainer, "sports">): boolean {
  return trainer.sports.some((sport) => sport.slug || sport.parentSlug);
}

function sharesExactSport(current: Pick<PublishedTrainer, "sports">, other: PublishedTrainer): boolean {
  const sports = new Set(current.sports.map((sport) => sport.slug).filter(Boolean));
  return other.sports.some((sport) => sports.has(sport.slug));
}

/** Same section, and not the same sport. Yoga under yoga stays an exact sport. */
function sharesRelatedCategory(current: Pick<PublishedTrainer, "sports">, other: PublishedTrainer): boolean {
  const parents = new Set(current.sports.map((sport) => sport.parentSlug).filter(Boolean));
  return other.sports.some((sport) => parents.has(sport.parentSlug) || parents.has(sport.slug));
}

/**
 * Same city first, then the same sport, then a related section, then everyone else.
 * 0 same city and sport, 1 same city and section, 2 same city,
 * 3 same sport, 4 related section, 5 the rest.
 */
export function similarTrainerTier(current: PublishedTrainer, other: PublishedTrainer): number {
  const sameCity = Boolean(current.city.slug) && other.city.slug === current.city.slug;
  const sameSport = sharesExactSport(current, other);
  const related = !sameSport && sharesRelatedCategory(current, other);
  if (sameCity && sameSport) return 0;
  if (sameCity && related) return 1;
  if (sameCity) return 2;
  if (sameSport) return 3;
  if (related) return 4;
  return 5;
}

/** Up to six other published cards. A card with no sport stays without this list. */
export function similarTrainers(
  catalog: readonly PublishedTrainer[],
  trainer: PublishedTrainer,
  limit = SIMILAR_TRAINER_LIMIT,
  compare: (left: PublishedTrainer, right: PublishedTrainer) => number = () => 0,
): PublishedTrainer[] {
  if (!hasListedSport(trainer)) return [];
  const ranked = catalog.flatMap((item, index) => (
    item.slug === trainer.slug ? [] : [{ item, index, tier: similarTrainerTier(trainer, item) }]
  ));
  ranked.sort((left, right) => (
    left.tier - right.tier || compare(left.item, right.item) || left.index - right.index
  ));
  return ranked.slice(0, limit).map((row) => row.item);
}

export function trainersForCategory(categorySlug: string): PublishedTrainer[] {
  return trainersMatchingCategory(PUBLISHED_TRAINERS, categorySlug);
}

export function trainersForCity(citySlug: string): PublishedTrainer[] {
  return PUBLISHED_TRAINERS.filter((trainer) => trainer.city.slug === citySlug);
}

export function sportLine(trainer: PublishedTrainer): string {
  return trainer.sports.map((sport) => sport.label).join(", ");
}

/**
 * No audience means adults. Children and teens stay empty until the trainer sets them.
 * A list that already names an audience is kept as written, including a child-only list.
 */
export function effectiveAudiences(audiences: readonly TrainerAudience[]): TrainerAudience[] {
  if (audiences.length === 0) return ["adult"];
  return [...audiences];
}

/** «Для себя» is adults. «Для ребёнка» is children and teens together. */
export function matchesCatalogAudience(
  audiences: readonly TrainerAudience[],
  filter: "self" | "child" | "adult",
): boolean {
  const list = effectiveAudiences(audiences);
  if (filter === "child") return CHILD_FILTER_AUDIENCES.some((audience) => list.includes(audience));
  return list.includes("adult");
}

export function audienceLabels(trainer: { audiences: readonly TrainerAudience[] }): string[] {
  const labels: Record<TrainerAudience, string> = {
    adult: "Взрослые",
    teen: "Подростки",
    kid: "Дети",
  };
  return effectiveAudiences(trainer.audiences).map((audience) => labels[audience]);
}
