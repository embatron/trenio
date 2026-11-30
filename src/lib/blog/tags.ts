import { blogSlugFromTitle, blogTextLength } from "@/lib/blog/document";
import {
  listPublishedSportCategories,
  type SportTaxonomyChild,
} from "@/lib/catalog/sport-taxonomy";

export const BLOG_TAG_MAX = 7;
export const BLOG_TAG_LABEL_MAX = 40;
export const BLOG_TOPIC_MIN_TRAINERS = 3;

export type BlogTagKind = "category" | "sport" | "topic" | "author";

export type BlogTagChoice = {
  id: string;
  slug: string;
  label: string;
  kind: BlogTagKind;
  parentSlug: string;
};

type TagSeed = {
  slug: string;
  label: string;
  kind: "category" | "sport";
  parentSlug: string;
  sort: number;
};

type TopicSeed = {
  slug: string;
  label: string;
  stems: string[];
};

/**
 * Themes that published trainer descriptions repeat and that are not already a catalog name.
 * A row is stored only when the stem occurs in at least three descriptions.
 */
export const BLOG_TOPIC_SEEDS: TopicSeed[] = [
  { slug: "pohudenie", label: "Похудение", stems: ["похуден"] },
  { slug: "s-nulya", label: "С нуля", stems: ["нуля", "нович"] },
  { slug: "personalnye", label: "Персональные тренировки", stems: ["персональн"] },
  { slug: "dlya-detej", label: "Для детей", stems: ["дети", "детей", "детям", "детьми", "детск"] },
  { slug: "dlya-podrostkov", label: "Для подростков", stems: ["подрост"] },
  { slug: "dieta", label: "Диета", stems: ["диет"] },
  { slug: "tehnika", label: "Техника", stems: ["техник"] },
  { slug: "zdorove", label: "Здоровье", stems: ["здоров"] },
  { slug: "vynoslivost", label: "Выносливость", stems: ["вынослив"] },
  { slug: "motivaciya", label: "Мотивация", stems: ["мотивац"] },
  { slug: "lyubitelyam", label: "Любителям", stems: ["любител"] },
  { slug: "sustavy", label: "Суставы", stems: ["сустав"] },
];

export function normalizeTagKey(value: string) {
  return value.trim().toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ");
}

/** Blog tags are stored and shown in lowercase. Search still folds case, ё, and a loose spelling. */
export function presentTagLabel(label: string) {
  return label.toLocaleLowerCase("ru-RU").replace(/ё/g, "е").replace(/\s+/g, " ").trim();
}

export function cleanTagLabel(raw: string) {
  const label = raw.replace(/\s+/g, " ").trim();
  if (blogTextLength(label) < 2 || blogTextLength(label) > BLOG_TAG_LABEL_MAX) return null;
  if (!/\p{L}/u.test(label)) return null;
  if (/https?:|www\.|@/i.test(label)) return null;
  return label;
}

function formsOf(item: {
  label: string;
  titleGenitive?: string;
  titleBare?: string;
  titleLine?: string;
  titleRest?: string;
  aliases?: string[];
}) {
  return [
    item.label,
    item.titleGenitive,
    item.titleBare,
    item.titleLine,
    item.titleRest,
    ...(item.aliases ?? []),
  ];
}

export function taxonomyTagSeeds(): TagSeed[] {
  const seeds: TagSeed[] = [];
  listPublishedSportCategories().forEach((category, categoryIndex) => {
    const sportOwnsSlug = category.children.some((sport) => sport.slug === category.slug);
    if (!sportOwnsSlug) {
      seeds.push({
        slug: category.slug,
        label: category.label,
        kind: "category",
        parentSlug: "",
        sort: categoryIndex * 1000,
      });
    }
    category.children.forEach((sport, sportIndex) => {
      seeds.push({
        slug: sport.slug,
        label: sport.label,
        kind: "sport",
        parentSlug: category.slug,
        sort: categoryIndex * 1000 + sportIndex + 1,
      });
    });
  });
  return seeds;
}

type TaxHit = { slug: string; label: string; kind: "category" | "sport" };

function taxonomyIndex() {
  const seeds = taxonomyTagSeeds();
  const bySlug = new Map(seeds.map((seed) => [seed.slug, seed]));
  const byKey = new Map<string, TaxHit>();
  const categories = listPublishedSportCategories();

  function keep(form: string | undefined, hit: TaxHit, overwrite: boolean) {
    const key = normalizeTagKey(form ?? "");
    if (key.length < 2) return;
    if (!overwrite && byKey.has(key)) return;
    byKey.set(key, hit);
  }

  function hitOf(slug: string, label: string, kind: "category" | "sport"): TaxHit {
    return { slug, label, kind };
  }

  categories.forEach((category) => {
    const seed = bySlug.get(category.slug);
    if (!seed) return;
    keep(category.label, hitOf(seed.slug, seed.label, seed.kind), true);
  });
  categories.forEach((category) => {
    category.children.forEach((sport) => {
      keep(sport.label, hitOf(sport.slug, sport.label, "sport"), true);
    });
  });
  categories.forEach((category) => {
    const seed = bySlug.get(category.slug);
    if (!seed) return;
    const hit = hitOf(seed.slug, seed.label, seed.kind);
    for (const form of formsOf(category)) keep(form, hit, false);
  });
  categories.forEach((category) => {
    category.children.forEach((sport: SportTaxonomyChild) => {
      const hit = hitOf(sport.slug, sport.label, "sport");
      for (const form of formsOf(sport)) keep(form, hit, false);
    });
  });
  return { seeds, bySlug, byKey };
}

let cachedIndex: ReturnType<typeof taxonomyIndex> | null = null;

function index() {
  if (!cachedIndex) cachedIndex = taxonomyIndex();
  return cachedIndex;
}

function topicMatches(topic: TopicSeed, key: string) {
  const labelKey = normalizeTagKey(topic.label);
  if (key === labelKey) return true;
  return topic.stems.some((stem) => key.includes(normalizeTagKey(stem)));
}

export type ResolvedTag = {
  slug: string;
  label: string;
  kind: BlogTagKind;
  parentSlug: string;
  sort: number;
};

/** The catalog row, the dictionary row, or a new author tag. Null when the text cannot be a tag. */
export function resolveTagText(raw: string): ResolvedTag | null {
  const label = cleanTagLabel(raw);
  if (!label) return null;
  const key = normalizeTagKey(label);
  const tax = index().byKey.get(key);
  if (tax) {
    const seed = index().bySlug.get(tax.slug);
    return {
      slug: tax.slug,
      label: presentTagLabel(tax.label),
      kind: tax.kind,
      parentSlug: seed?.parentSlug ?? "",
      sort: seed?.sort ?? 0,
    };
  }
  const topic = BLOG_TOPIC_SEEDS.find((item) => topicMatches(item, key));
  if (topic) {
    return {
      slug: topic.slug,
      label: presentTagLabel(topic.label),
      kind: "topic",
      parentSlug: "",
      sort: 100000 + BLOG_TOPIC_SEEDS.indexOf(topic),
    };
  }
  const slug = blogSlugFromTitle(label);
  if (!slug) return null;
  return {
    slug,
    label: presentTagLabel(label),
    kind: "author",
    parentSlug: "",
    sort: 200000,
  };
}

/** Topics whose stems show up in at least `min` separate descriptions. */
export function sharedTopics(texts: string[], min = BLOG_TOPIC_MIN_TRAINERS) {
  return BLOG_TOPIC_SEEDS.filter((topic) => {
    let found = 0;
    for (const text of texts) {
      if (topicMatches(topic, normalizeTagKey(text))) found += 1;
      if (found >= min) return true;
    }
    return false;
  });
}

export function primaryTaxonomyTag<T extends { kind: string }>(tags: T[]) {
  return tags.find((tag) => tag.kind === "category" || tag.kind === "sport") ?? null;
}

export function plainTrainerText(parts: string[]) {
  return parts
    .join(" ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\+?\d[\d\s()-]{8,}\d/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
