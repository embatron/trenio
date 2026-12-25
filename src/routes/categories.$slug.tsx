import { createFileRoute, Link, notFound, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { CategoryLink } from "@/lib/catalog/category-routes";
import {
  categorySlugRoute,
  getSportTaxonomyChild,
  getSportTaxonomyChildInCategory,
  getSportTaxonomyParent,
  getParentCategoryFeaturedImage,
  getTopLevelSportCategory,
  categorySearchDescription,
  phraseAsWritten,
  type CategoryRouteRef,
} from "@/lib/catalog/sport-taxonomy";
import { categoryAbout } from "@/lib/catalog/category-copy";
import { TRAINER_INVITE_LINE } from "@/lib/catalog/trainer-welcome";
import { CatalogTrainerCard } from "@/components/catalog-trainer-card";
import { ClubCatalogCard } from "@/components/club-catalog-card";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { listCatalogTrainersFn } from "@/lib/catalog/catalog-trainers";
import { listCatalogClubs } from "@/lib/clubs/functions";
import type { ClubRecord } from "@/lib/clubs/model";
import { matchesCatalogAudience, TRAINER_FORMAT_OPTIONS, trainersMatchingCategory, type PublishedTrainer } from "@/lib/catalog/published-trainers";
import { compareByPopularity, compareByRating, compareByReviews, popularityChecklist, popularityScore, ratingFor, type TrainerRatingSnapshot } from "@/lib/catalog/trainer-popularity";
import { compareTrainerPrice, listTrainerPricesFn, priceForCard, type TrainerPriceMap } from "@/lib/catalog/trainer-price";
import { listTrainerRatingSummariesFn } from "@/lib/catalog/trainer-reviews";
import { categoryRouteHead } from "@/lib/seo/catalog";
import { documentLead, siteTitle } from "@/lib/seo/site";
import { pluralRu } from "@/lib/ru-plural";
import { toggleFilterValue } from "@/lib/catalog/belarus-settlements";
import { filterBelarusCities, resolveBelarusCity } from "@/lib/catalog/city-taxonomy";
import { cityCatalogSlug, listCityCatalogPages } from "@/lib/catalog/city-pages";
import { MAP_ALL_CITIES } from "@/lib/catalog/map-city";
import {
  catalogCategorySports,
  catalogSportById,
  catalogSportByName,
  catalogSportLocation,
  catalogFindRest,
  catalogFindVoice,
  filterCatalogSports,
  linkedSportCities,
  sportCrowdPhrase,
  trainerMatchesSportSelection,
  trainersInCityPhrase,
  type CatalogSport,
} from "@/lib/catalog/catalog-sports";
import {
  emptyCatalogPlace,
  resolveVisitorPlaceFn,
  writeVisitorPlace,
  type CatalogPlace,
  type VisitorPlace,
} from "@/lib/catalog/visitor-place";
import { catalogFilterCities, leadCityNames, resolveSearchCity, readVisitorPlaceCookie } from "@/lib/catalog/search-city";
import {
  clearCatalogFilters,
  emptyCatalogFilters,
  readCatalogFilters,
  writeCatalogFilters,
  type CatalogFilterMemory,
} from "@/lib/catalog/catalog-filters";

export const Route = createFileRoute("/categories/$slug")({
  beforeLoad: ({ params }) => {
    const load = categorySlugRoute(params.slug);
    if (load.kind === "child") {
      throw redirect({
        to: "/categories/$parentSlug/$childSlug",
        params: { parentSlug: load.parentSlug, childSlug: load.childSlug },
      });
    }
    if (load.kind === "parent") {
      throw redirect({
        to: "/categories/$slug",
        params: { slug: load.parentSlug },
      });
    }
    if (load.kind === "missing") throw notFound();
  },
  head: ({ params }) => {
    const c = resolveParentCategory(params.slug);
    const voice = categoryVoice(c);
    const sport = catalogSportById(params.slug);
    const find = sport ? catalogFindVoice(sport) : null;
    const title = find
      ? categoryPageTitle(find.keyword, find.po, find.who)
      : categoryPageTitle(voice.keyword, voice.po);
    const path = `/categories/${params.slug}`;
    const desc = categorySearchDescription(
      documentLead(title),
      categoryHeroLead(voice.keyword, categoryTopicLabels(c), [], voice.po, sport ? sportCrowdPhrase(sport) : undefined),
      getTopLevelSportCategory(params.slug)?.aliases,
    );
    return categoryRouteHead({
      title,
      description: desc,
      path,
      parentSlug: params.slug,
      faq: c.faq,
      crumbs: [
        { name: "Главная", path: "/" },
        { name: "Категории", path: "/categories" },
        { name: c.title, path },
      ],
    });
  },
  loader: async () => {
    const [ratings, prices, place, trainers, clubs] = await Promise.all([
      listTrainerRatingSummariesFn(),
      listTrainerPricesFn(),
      resolveVisitorPlaceFn(),
      listCatalogTrainersFn(),
      listCatalogClubs(),
    ]);
    return { ratings, prices, place, trainers, clubs };
  },
  component: CategoryPage,
});

type Category = {
  slug: string;
  title: string;
  titleGenitive: string;
  lead: string;
  subSports: string[];
  related: (CategoryRouteRef & { label: string })[];
  about: string[];
  faq: { q: string; a: string }[];
  stats: { trainers: number; clubs: number; avgPrice: number; avgRating: number };
  isEmpty?: boolean;
};

const RELATED_DEFAULT: Category["related"] = [
  { parentSlug: "edinoborstva", childSlug: "boks", label: "Бокс" },
  { parentSlug: "edinoborstva", childSlug: "kikboksing", label: "Кикбоксинг" },
  { parentSlug: "edinoborstva", childSlug: "mma", label: "MMA" },
  { parentSlug: "fitnes", label: "Фитнес" },
  { parentSlug: "yoga", childSlug: "yoga", label: "Йога" },
  { parentSlug: "plavanie", childSlug: "plavanie", label: "Плавание" },
];

const CATEGORIES: Record<string, Category> = {
  boks: {
    slug: "boks",
    title: "Бокс",
    titleGenitive: "боксу",
    lead: "Найдите тренера по боксу — от первого занятия до подготовки к соревнованиям.",
    subSports: [
      "Классический бокс",
      "Любительский бокс",
      "Бокс для женщин",
      "Бокс для детей",
      "Подготовка к соревнованиям",
      "Силовая база",
    ],
    related: [
      { parentSlug: "edinoborstva", childSlug: "kikboksing", label: "Кикбоксинг" },
      { parentSlug: "edinoborstva", childSlug: "mma", label: "MMA" },
      { parentSlug: "edinoborstva", label: "Единоборства" },
      { parentSlug: "fitnes", childSlug: "ofp", label: "ОФП" },
      { parentSlug: "fitnes", label: "Фитнес" },
      { parentSlug: "edinoborstva", childSlug: "samooborona", label: "Самооборона" },
    ],
    about: [],
    faq: [
      {
        q: "Можно ли заниматься без опыта?",
        a: "Да. Большинство тренеров на платформе работают с новичками — первое занятие почти всегда вводное.",
      },
      {
        q: "Нужна ли своя экипировка?",
        a: "На первое занятие — нет. Перчатки и бинты обычно есть в зале или у тренера. Свою экипировку покупают через 2–3 недели.",
      },
      {
        q: "С какого возраста берут детей?",
        a: "Чаще с 7 лет — в детских группах. Некоторые тренеры работают с детьми с 5 лет в игровом формате.",
      },
      {
        q: "Сколько стоит одно занятие?",
        a: "В среднем 35–55 BYN за персональное и 15–25 BYN за групповое. В пакете из 10 занятий цена ниже.",
      },
    ],
    stats: { trainers: 0, clubs: 0, avgPrice: 0, avgRating: 0 },
  },
  edinoborstva: {
    slug: "edinoborstva",
    title: "Единоборства",
    titleGenitive: "единоборствам",
    lead: "Тренеры по боксу, кикбоксингу, MMA, тайскому боксу и борьбе — для взрослых и детей.",
    subSports: [
      "Бокс",
      "Кикбоксинг",
      "MMA",
      "Тайский бокс",
      "Дзюдо",
      "Самбо",
      "Грэпплинг",
      "Каратэ",
    ],
    related: RELATED_DEFAULT,
    about: [],
    faq: [
      {
        q: "Чем отличается бокс от кикбоксинга?",
        a: "В боксе работают только руками, в кикбоксинге добавляются удары ногами и колени.",
      },
      {
        q: "Опасно ли это?",
        a: "На уровне тренировок — нет. Контактные спарринги тренер подключает постепенно и только в защитной экипировке.",
      },
    ],
    stats: { trainers: 0, clubs: 0, avgPrice: 0, avgRating: 0 },
  },
  yoga: {
    slug: "yoga",
    title: "Йога",
    titleGenitive: "йоге, пилатесу и растяжке",
    lead: "Тренеры по йоге, пилатесу и стретчингу — для разных уровней подготовки.",
    subSports: [
      "Хатха-йога",
      "Виньяса",
      "Аштанга",
      "Йога для начинающих",
      "Йога для беременных",
      "Йога-терапия",
    ],
    related: [
      { parentSlug: "yoga", childSlug: "pilates", label: "Пилатес" },
      { parentSlug: "fitnes", label: "Фитнес" },
      { parentSlug: "reabilitaciya", childSlug: "lfk", label: "ЛФК" },
      { parentSlug: "tancy", label: "Танцы" },
      { parentSlug: "plavanie", childSlug: "plavanie", label: "Плавание" },
    ],
    about: [],
    faq: [
      {
        q: "Нужна ли растяжка с детства?",
        a: "Нет. Большинство учеников приходят без подготовки — это нормально.",
      },
    ],
    stats: { trainers: 0, clubs: 0, avgPrice: 0, avgRating: 0 },
  },
  fitnes: {
    slug: "fitnes",
    title: "Фитнес",
    titleGenitive: "фитнесу",
    lead: "Персональные тренеры по фитнесу, силовому тренингу и кроссфиту.",
    subSports: [
      "Похудение",
      "Набор массы",
      "Силовой тренинг",
      "Кроссфит",
      "ОФП",
      "Реабилитация",
    ],
    related: RELATED_DEFAULT,
    about: [],
    faq: [
      {
        q: "Сколько раз в неделю заниматься?",
        a: "Обычно 2–3 раза. Этого достаточно для устойчивого прогресса при адекватной нагрузке.",
      },
    ],
    stats: { trainers: 0, clubs: 0, avgPrice: 0, avgRating: 0 },
  },
  kerling: {
    slug: "kerling",
    title: "Кёрлинг",
    titleGenitive: "кёрлингу",
    lead: `Пока ни одного тренера на платформе. ${TRAINER_INVITE_LINE}`,
    subSports: ["Для начинающих", "Команды", "Дети", "Соревнования"],
    related: [
      { parentSlug: "zima", childSlug: "hokkej", label: "Хоккей" },
      { parentSlug: "zima", childSlug: "figurnoe-katanie", label: "Фигурное катание" },
      { parentSlug: "zima", childSlug: "snoubord", label: "Сноуборд" },
      { parentSlug: "fitnes", label: "Фитнес" },
    ],
    about: [],
    faq: [
      {
        q: "Когда появятся тренеры?",
        a: `Направление открыто. ${TRAINER_INVITE_LINE} В каталоге профиль появится после публикации.`,
      },
    ],
    stats: { trainers: 0, clubs: 0, avgPrice: 0, avgRating: 0 },
    isEmpty: true,
  },
};

function withAbout(category: Category, parentSlug?: string): Category {
  const about = categoryAbout(parentSlug ?? category.slug, parentSlug ? category.slug : undefined);
  return about.length ? { ...category, about } : category;
}

function resolveParentCategory(slug: string): Category {
  return withAbout(CATEGORIES[slug] ?? fallbackCategory(slug));
}

/** Dative phrase after «по»: «командным играм», «футболу». A bare genitive drops «по». */
export function categoryKeyword(category: Pick<Category, "slug" | "titleGenitive">, parentSlug?: string) {
  return categoryVoice(category, parentSlug).keyword;
}

export function categoryVoice(
  category: Pick<Category, "slug" | "titleGenitive">,
  parentSlug?: string,
): { keyword: string; po: boolean } {
  if (parentSlug) {
    const child = getSportTaxonomyChildInCategory(parentSlug, category.slug);
    if (child?.titleBare) return { keyword: child.titleBare, po: false };
    return { keyword: child?.titleGenitive ?? category.titleGenitive, po: true };
  }
  return {
    keyword: getTopLevelSportCategory(category.slug)?.titleGenitive ?? category.titleGenitive,
    po: true,
  };
}

export function categoryPageTitle(keyword: string, po = true, who = "тренера") {
  const rest = keyword ? (po ? ` по ${keyword}` : ` ${keyword}`) : "";
  return siteTitle(`Найти ${who}${rest}`);
}

export function categoryTopicLabels(category: Pick<Category, "slug" | "subSports">, parentSlug?: string) {
  if (!parentSlug) {
    const children = getTopLevelSportCategory(category.slug)?.children ?? [];
    if (children.length) return children.map((child) => child.label);
  }
  return category.subSports;
}

function topicInSentence(item: string) {
  const letters = [...item].filter((char) => /\p{L}/u.test(char)).join("");
  if (letters.length > 0 && letters === letters.toUpperCase()) return item;
  const first = item.charAt(0);
  if (/[A-Za-z0-9]/.test(first)) return item;
  return first.toLowerCase() + item.slice(1);
}

export function categoryHeroLead(
  keyword: string,
  topics: string[],
  aliases: string[] = [],
  po = true,
  who?: string,
) {
  const name = po ? `по ${keyword}` : keyword;
  const crowd = who?.trim() || `Тренеры ${name}`;
  const list = topics.map(topicInSentence).join(", ");
  const extra = aliases
    .filter((alias) => alias.toLowerCase() !== keyword.toLowerCase())
    .slice(0, 2)
    .join(", ");
  const focus = list
    ? `${crowd} в Беларуси: ${list}.`
    : `${crowd} в Беларуси${extra ? `, в том числе ${extra}` : ""}.`;
  return `${focus} Подбор по городу, цене и формату — индивидуально или в группе, для взрослых и детей.`;
}

export function resolveChildCategory(parentSlug: string, childSlug: string): Category | null {
  const childInCategory = getSportTaxonomyChildInCategory(parentSlug, childSlug);
  if (!childInCategory) return null;

  const mock = CATEGORIES[childSlug];
  if (mock) {
    return withAbout({
      ...mock,
      related: withParentSlug(mock.related, parentSlug),
    }, parentSlug);
  }

  return withAbout(fallbackChildCategory(parentSlug, childSlug), parentSlug);
}

function withParentSlug(
  related: Category["related"],
  parentSlug: string,
): Category["related"] {
  return related.map((item) => ({
    ...item,
    parentSlug: item.childSlug ? item.parentSlug : item.parentSlug || parentSlug,
  }));
}

function fallbackChildCategory(parentSlug: string, childSlug: string): Category {
  const parentCategory = getTopLevelSportCategory(parentSlug);
  const child = getSportTaxonomyChildInCategory(parentSlug, childSlug);
  if (!parentCategory || !child) {
    return fallbackCategory(childSlug);
  }

  return {
    slug: childSlug,
    title: child.label,
    titleGenitive: child.titleGenitive ?? phraseAsWritten(child.label),
    lead: `${child.label} в разделе «${parentCategory.label}»: подбор тренера по городу, цене и формату занятий.`,
    subSports: [
      "С нуля",
      "Для детей",
      "Для взрослых",
      "Индивидуально",
      "В группе",
      "Подготовка к соревнованиям",
    ],
    related: [
      { parentSlug, label: parentCategory.label },
      ...parentCategory.children
        .filter((sport) => sport.slug !== childSlug)
        .slice(0, 7)
        .map((sport) => ({
          parentSlug,
          childSlug: sport.slug,
          label: sport.label,
        })),
    ],
    about: [],
    faq: [
      {
        q: "Как связаться с тренером?",
        a: "На карточке тренера есть иконки Telegram и сообщения. Сообщение на сайте открывается в новой вкладке. Можно также показать телефон.",
      },
    ],
    stats: { trainers: 0, clubs: 0, avgPrice: 0, avgRating: 0 },
  };
}
function getStatsFromCount(_count: string): Category["stats"] {
  return { trainers: 0, clubs: 0, avgPrice: 0, avgRating: 0 };
}

function fallbackCategory(slug: string): Category {
  const topLevelCategory = getTopLevelSportCategory(slug);
  const child = getSportTaxonomyChild(slug);
  const parentCategory = child ? getSportTaxonomyParent(slug) : undefined;
  const title =
    topLevelCategory?.label ??
    child?.label ??
    slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const lead = topLevelCategory
    ? `${topLevelCategory.description} Подбор по городу, цене и формату занятий.`
    : child && parentCategory
      ? `${child.label} в разделе «${parentCategory.label}»: подбор тренера по городу, цене и формату занятий.`
      : `Тренеры по направлению «${title}» — подбор по городу, цене и формату.`;
  const subSports = topLevelCategory?.children.length
    ? topLevelCategory.children.map((sport) => sport.label)
    : child
      ? [
          "С нуля",
          "Для детей",
          "Для взрослых",
          "Индивидуально",
          "В группе",
          "Подготовка к соревнованиям",
        ]
      : ["Для начинающих", "Для опытных", "Дети", "Взрослые"];
  const related = topLevelCategory?.children.length
    ? topLevelCategory.children.map((sport) => ({
        parentSlug: topLevelCategory.slug,
        childSlug: sport.slug,
        label: sport.label,
      }))
    : parentCategory
      ? [
          { parentSlug: parentCategory.slug, label: parentCategory.label },
          ...parentCategory.children
            .filter((sport) => sport.slug !== slug)
            .slice(0, 7)
            .map((sport) => ({
              parentSlug: parentCategory.slug,
              childSlug: sport.slug,
              label: sport.label,
            })),
        ]
      : RELATED_DEFAULT;
  const stats = topLevelCategory
    ? getStatsFromCount(topLevelCategory.count)
    : parentCategory
      ? { trainers: 0, clubs: 0, avgPrice: 0, avgRating: 0 }
      : { trainers: 0, clubs: 0, avgPrice: 0, avgRating: 0 };
  return {
    slug,
    title,
    titleGenitive: topLevelCategory?.titleGenitive ?? child?.titleGenitive ?? phraseAsWritten(title),
    lead,
    subSports,
    related,
    about: [],
    faq: [
      {
        q: "Как связаться с тренером?",
        a: "На карточке тренера есть иконки Telegram и сообщения. Сообщение на сайте открывается в новой вкладке. Можно также показать телефон.",
      },
    ],
    stats,
  };
}

type TrainerCard = {
  slug: string;
  name: string;
  firstName: string;
  lastName: string;
  trusted: boolean;
  photo: string;
  sub: string;
  desc: string;
  tags: string[];
  sports: Array<{ slug: string; parentSlug: string; label: string }>;
  citySlug: string;
  rating: string;
  reviews: number;
  positiveReviews: number;
  recentPositiveReviews: number;
  views: number;
  engaged: number;
  saves: number;
  likes: number;
  likePace: number;
  catalogScore: number;
  cardFilled: number;
  contactsFilled: number;
  price: number | null;
  city: string;
  district: string;
  badge?: string;
  experience: number;
  audiences: Array<"adult" | "kid" | "teen">;
  formats: Array<"individual" | "group" | "online" | "offline">;
  sportSlugs: string[];
  sportParents: string[];
  phone: string;
  instagram: string;
  telegram: string;
  email: string;
};

function toCategoryCard(trainer: PublishedTrainer, ratings: Record<string, TrainerRatingSnapshot>, prices: TrainerPriceMap): TrainerCard {
  const rating = ratingFor(trainer.slug, ratings);
  const fill = popularityChecklist({
    photo: trainer.photo,
    bio: trainer.bio,
    sports: trainer.sports,
    experience: trainer.experience,
    price: trainer.priceFrom,
    formats: trainer.formats,
    city: trainer.city.label,
    phone: trainer.phone,
    instagram: trainer.instagram,
    telegram: trainer.telegram,
    email: trainer.email,
  });
  return {
    slug: trainer.slug,
    name: trainer.name,
    firstName: trainer.firstName,
    lastName: trainer.lastName,
    trusted: trainer.trusted === true,
    photo: trainer.photo,
    sub: trainer.primarySport.label,
    desc: trainer.bio,
    tags: trainer.sports.map((sport) => sport.label),
    sports: trainer.sports.map((sport) => ({ slug: sport.slug, parentSlug: sport.parentSlug, label: sport.label })),
    citySlug: trainer.city.slug,
    rating: rating.rating,
    reviews: rating.reviews,
    positiveReviews: rating.positiveReviews,
    recentPositiveReviews: rating.recentPositiveReviews,
    views: rating.views,
    engaged: rating.engaged,
    saves: rating.saves,
    likes: rating.likes,
    likePace: rating.likePace,
    cardFilled: trainer.cardFilled ?? fill.card,
    contactsFilled: trainer.contactsFilled ?? fill.contacts,
    verified: trainer.trusted === true,
    catalogScore: popularityScore({
      rating: rating.rating,
      reviews: rating.reviews,
      positiveReviews: rating.positiveReviews,
      recentPositiveReviews: rating.recentPositiveReviews,
      views: rating.views,
      engaged: rating.engaged,
      saves: rating.saves,
      likes: rating.likes,
      likePace: rating.likePace,
      cardFilled: trainer.cardFilled ?? fill.card,
      contactsFilled: trainer.contactsFilled ?? fill.contacts,
      verified: trainer.trusted === true,
    }),
    price: priceForCard(trainer.slug, trainer.priceFrom, prices),
    city: trainer.city.label,
    district: trainer.district,
    experience: trainer.experience,
    audiences: trainer.audiences,
    formats: trainer.formats,
    sportSlugs: trainer.sports.map((sport) => sport.slug),
    sportParents: trainer.sports.map((sport) => sport.parentSlug),
    phone: trainer.phone,
    instagram: trainer.instagram,
    telegram: trainer.telegram,
    email: trainer.email,
  };
}

function generateTrainers(
  category: Category,
  trainers: PublishedTrainer[],
  ratings: Record<string, TrainerRatingSnapshot>,
  prices: TrainerPriceMap,
): TrainerCard[] {
  return trainersMatchingCategory(trainers, category.slug).map((trainer) => toCategoryCard(trainer, ratings, prices));
}

const LOCAL_STAGE_PHOTO: Record<string, string> = {
  raketki: "/images/categories/stage/raketki.png",
  edinoborstva: "/images/categories/stage/edinoborstva.png",
  fitnes: "/images/categories/stage/fitnes.png",
  plavanie: "/images/categories/stage/plavanie.png",
  komandnye: "/images/categories/stage/komandnye.png",
  beg: "/images/categories/stage/beg.png",
  tancy: "/images/categories/stage/tancy.png",
  gimnastika: "/images/categories/stage/gimnastika.png",
  yoga: "/images/categories/stage/yoga.png",
  zima: "/images/categories/stage/zima.png",
  velo: "/images/categories/stage/velo.png",
  reabilitaciya: "/images/categories/stage/reabilitaciya.png",
  outdoor: "/images/categories/stage/outdoor.png",
  klub: "/images/categories/stage/klub.png",
  intellekt: "/images/categories/stage/intellekt.png",
};

const PAGE_CSS = `

.cat-page { background: var(--white); }
.cat-hero { padding-top: 12px; background: var(--white); }
.cat-hero.is-photo-stage {
  min-height: 440px;
  margin-top: calc(var(--header-h, 96px) * -1);
  padding-top: calc(var(--header-h, 96px) + 28px);
  padding-bottom: 40px;
  background:
    linear-gradient(color-mix(in srgb, var(--light-bg) 84%, transparent), color-mix(in srgb, var(--light-bg) 84%, transparent)),
    var(--stage-photo) 115% top / cover no-repeat;
}
.cat-hero.is-photo-stage .layout-container { grid-template-columns: minmax(0, 1fr) minmax(240px, 36%); }
.cat-hero.is-photo-stage .cat-hero__copy { max-width: 40rem; }
.cat-hero.is-photo-stage .cat-hero__photo { display: none; }
.cat-hero .layout-container { display: grid; gap: calc(var(--layout-gap) * 0.8); align-items: center; }
.cat-hero .layout-container:has(.cat-hero__photo) { grid-template-columns: minmax(0, 1fr) 256px; }
.cat-hero__copy { display: grid; gap: calc(var(--layout-gap) * 0.8); min-width: 0; }
.cat-hero__head { display: grid; gap: 8px; }
.cat-hero__crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; font-size: 13px; line-height: 1.3; color: var(--muted); }
.cat-hero__crumbs a { color: var(--muted); text-decoration: none; }
.cat-hero__crumbs a:hover { color: var(--primary); }
.cat-hero__photo { width: 100%; aspect-ratio: 1; object-fit: contain; border-radius: var(--card-radius); display: block; }
.cat-hero__title { margin: 0; font-size: var(--fs-page); line-height: 1.15; letter-spacing: var(--tracking-heading); font-weight: var(--fw-heading); color: var(--dark); }
.cat-hero__title em { font-style: normal; color: var(--primary); }
.cat-hero__lead { margin: 0; font-size: var(--fs-meta); line-height: 1.45; color: var(--muted); max-width: 68ch; font-weight: var(--fw-body); }
.cat-hero__lead a { color: var(--primary); font-weight: var(--fw-title); text-decoration: none; }
.cat-hero__lead a:hover { color: var(--primary-dark); }
.cat-hero__stats { display: flex; flex-wrap: wrap; gap: 8px 18px; align-items: center; }
.cat-hero__stat { display: inline-flex; align-items: center; gap: 6px; font-size: 14px; line-height: 1.2; font-weight: var(--fw-ui); color: var(--muted); }
.cat-hero__stat b { color: var(--dark); font-weight: var(--fw-title); }
.cat-hero__stat svg { width: 16px; height: 16px; flex: 0 0 auto; stroke: currentColor; stroke-width: var(--icon-stroke); fill: none; stroke-linecap: round; stroke-linejoin: round; color: var(--dark); }
.cat-hero__stat svg.is-star { fill: #ffb400; stroke: none; }
.cat-child-nav { padding-top: 0; }
.cat-child-nav__inner {
  display: flex;
  flex-wrap: wrap;
  gap: calc(8px * 0.9);
}
.cat-child-nav__tile {
  min-width: 0;
  width: auto;
  min-height: 32px;
  padding: 3px 12px;
  border-radius: 999px;
  background: var(--white);
  border: 1.5px solid var(--line);
  color: var(--dark);
  font-size: calc(13px * 0.9);
  font-weight: var(--fw-ui);
  letter-spacing: -0.01em;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  line-height: 1.25;
  transition: border-color 0.18s ease, color 0.18s ease, background 0.18s ease;
}
.cat-child-nav__tile:hover {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
}
.cat-child-nav__tile:focus-visible {
  outline: 3px solid rgba(var(--primary-rgb), 0.35);
  outline-offset: 2px;
}
.cat-child-nav__tile.is-active {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
}
.cat-child-nav__tile.is-active:hover {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
}

.cat-body { align-items: start; }
.cat-filters { position: sticky; top: calc(var(--header-clearance, 80px) + 16px); align-self: start; background: var(--white); border: 1px solid var(--line); border-radius: var(--card-radius); padding: 22px; }
.cat-filter { border-top: 1px solid var(--line); padding: 16px 0; }
.cat-filter:first-of-type { border-top: 0; padding-top: 0; }
.cat-filter__title { margin: 0 0 8px; font-size: 14px; font-weight: var(--fw-title); letter-spacing: 0.01em; line-height: 1.2; text-transform: none; color: var(--muted); }
.cat-place-note { margin: 8px 0 0; font-size: 12px; line-height: 1.4; color: var(--muted); }
.cat-city-field { position: relative; }
.cat-city-input {
  width: 100%;
  min-height: 44px;
  padding: 10px 36px 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  font: inherit;
  font-size: 14px;
  font-weight: var(--fw-ui);
  color: var(--dark);
  background: var(--white);
}
.cat-city-input:focus {
  outline: none;
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(var(--primary-rgb), 0.12);
}
.cat-city-input::placeholder { color: var(--muted); font-weight: 500; }
.cat-city-clear {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 999px;
  background: var(--light-bg);
  color: var(--muted);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}
.cat-city-clear:hover { color: var(--primary); }
.cat-city-suggest {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  display: grid;
  gap: 4px;
  max-height: 180px;
  overflow-y: auto;
}
.cat-city-suggest button {
  width: 100%;
  text-align: left;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--radius-control);
  background: var(--light-bg);
  color: var(--dark);
  font: inherit;
  font-size: 13px;
  font-weight: var(--fw-title);
  cursor: pointer;
}
.cat-city-suggest button:hover { background: rgba(var(--primary-rgb), 0.08); color: var(--primary-dark); }
.cat-city-quick { display: flex; flex-wrap: wrap; gap: calc(6px * 0.9); margin-top: 10px; }
.cat-filter__opts { display: flex; flex-wrap: wrap; gap: calc(6px * 0.9); }
.cat-pill { padding: 4px 12px; border-radius: 999px; background: var(--light-bg); border: 1px solid transparent; color: var(--dark); font: inherit; font-size: 13px; font-weight: var(--fw-ui); line-height: 1.25; cursor: pointer; transition: background 0.16s ease, color 0.16s ease; display: inline-flex; align-items: center; }
a.cat-pill { text-decoration: none; }
.cat-sport-hint { display: block; margin-top: 2px; font-size: 11px; font-weight: var(--fw-ui); color: var(--muted); }
.cat-pill:hover { background: rgba(var(--primary-rgb), 0.08); }
.cat-pill.is-active { background: var(--primary); color: #fff; }
.cat-filter__check { display: flex; align-items: center; gap: 8px; padding: 6px 0; font-size: 14px; cursor: pointer; color: var(--dark); }
.cat-filter__check input { accent-color: var(--primary); }
.cat-price__values { display: flex; justify-content: space-between; align-items: baseline; font-size: 13px; color: var(--dark); margin-bottom: 10px; gap: 8px; }
.cat-price__values b { font-size: 14px; font-weight: var(--fw-title); color: var(--ink); }
.cat-price__values span { color: var(--muted); font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; display: block; }
.cat-price__slider { position: relative; height: 28px; margin: 0 10px; }
.cat-price__track { position: absolute; left: 0; right: 0; top: 50%; height: 4px; transform: translateY(-50%); background: var(--line); border-radius: 999px; }
.cat-price__fill { position: absolute; top: 50%; height: 4px; transform: translateY(-50%); background: linear-gradient(90deg, var(--primary), #ff7a59); border-radius: 999px; }
.cat-price__slider input[type="range"] { position: absolute; left: -10px; right: -10px; top: 0; width: calc(100% + 20px); height: 28px; -webkit-appearance: none; appearance: none; background: transparent; pointer-events: none; margin: 0; }
.cat-price__slider input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 20px; height: 20px; border-radius: 50%; background: var(--white); border: 2px solid var(--primary); box-shadow: 0 2px 8px rgba(0,0,0,.18); cursor: pointer; pointer-events: auto; }
.cat-price__slider input[type="range"]::-moz-range-thumb { width: 20px; height: 20px; border-radius: 50%; background: var(--white); border: 2px solid var(--primary); box-shadow: 0 2px 8px rgba(0,0,0,.18); cursor: pointer; pointer-events: auto; border-width: 2px; }
.cat-price__slider input[type="range"]::-moz-range-track { background: transparent; }
.cat-price__bounds { display: flex; justify-content: space-between; font-size: 11px; color: var(--muted); margin-top: 6px; }
.cat-filter__reset { width: 100%; padding: 10px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--white); color: var(--dark); font-weight: var(--fw-heading); font-size: 13px; cursor: pointer; margin-top: 8px; }
.cat-filter__reset:hover { border-color: var(--primary); color: var(--primary); }

.cat-results__head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--layout-gap); margin-bottom: var(--layout-gap); }
.cat-results__follow { margin-top: 28px; }
.cat-results__follow-title { margin: 0 0 16px; font-size: 18px; line-height: 1.2; font-weight: var(--fw-heading); color: var(--dark); }
.cat-results__count { font-size: 15px; color: var(--muted); font-weight: var(--fw-ui); }
.cat-results__count b { color: var(--dark); font-weight: var(--fw-title); }
.cat-results__map { display: inline-flex; align-items: center; min-height: 44px; margin-left: 6px; color: var(--primary); font-weight: var(--fw-heading); text-decoration: none; }
.cat-results__map:hover { color: var(--primary-dark); }
.cat-results__sort { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); }
.cat-results__sort select { min-height: 44px; padding: 0 14px; border: 1px solid var(--line); border-radius: var(--radius-control); font: inherit; font-size: 14px; background: var(--white); cursor: pointer; font-weight: var(--fw-heading); color: var(--dark); }
.cat-grid { align-items: stretch; }
.cat-empty {
  padding: 56px 36px; text-align: center; border-radius: var(--card-radius);
  background: linear-gradient(180deg, rgba(var(--primary-rgb), 0.06) 0%, rgba(var(--primary-rgb), 0) 100%);
  border: 1px solid rgba(var(--primary-rgb), 0.16); color: var(--text);
  display: grid; gap: 18px; justify-items: center;
}
.cat-empty__icon { width: 96px; height: 96px; border-radius: 50%; background: #fff; box-shadow: 0 12px 30px -12px rgba(var(--dark-rgb), 0.18); display: grid; place-items: center; color: var(--primary); }
.cat-empty__icon svg { width: 44px; height: 44px; stroke: currentColor; stroke-width: var(--icon-stroke); fill: none; stroke-linecap: round; stroke-linejoin: round; }
.cat-empty h3 { margin: 0; font-size: 24px; font-weight: var(--fw-heading); letter-spacing: -0.025em; color: var(--dark); }
.cat-empty p { margin: 0; max-width: 540px; color: var(--muted); font-size: 15px; line-height: 1.55; }
.cat-empty__actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-top: 4px; }
.cat-empty__btn { padding: 12px 22px; border-radius: var(--radius-control); font-size: 14px; font-weight: var(--fw-title); text-decoration: none; cursor: pointer; border: 0; }
.cat-empty__btn--primary { background: var(--primary); color: #fff; }
.cat-empty__btn--ghost { background: #fff; color: var(--dark); border: 1.5px solid var(--line); }
.cat-empty__suggest { margin-top: 22px; padding-top: 22px; border-top: 1px dashed rgba(var(--dark-rgb), 0.12); width: 100%; max-width: 640px; }
.cat-empty__suggest h4 { margin: 0 0 12px; font-size: 13px; font-weight: var(--fw-title); letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
.cat-empty__chips { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
.cat-empty__chip { padding: 8px 14px; border-radius: 999px; background: #fff; border: 1px solid var(--line); font-size: 13px; font-weight: var(--fw-heading); color: var(--dark); text-decoration: none; transition: border-color 0.15s ease, color 0.15s ease; }
.cat-empty__chip:hover { border-color: var(--primary); color: var(--primary); }

.cat-map-banner { margin-top: var(--layout-gap); display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--layout-gap); align-items: center; padding: 22px 26px; border: 1px solid var(--line); border-radius: var(--card-radius); background: linear-gradient(135deg, #1a1a1f 0%, #2a1a1a 100%); color: #fff; }
.cat-map-banner h3 { margin: 0 0 4px; font-size: 19px; font-weight: var(--fw-title); letter-spacing: -0.02em; }
.cat-map-banner p { margin: 0; color: rgba(255,255,255,0.7); font-size: 14px; }
.cat-map-banner a { min-height: 44px; padding: 12px 22px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-weight: var(--fw-title); cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; }

.cat-extra { display: grid; gap: var(--layout-section-y); padding-bottom: clamp(40px, 6vw, 60px); }
.cat-block { display: grid; gap: var(--layout-gap); }
.cat-block h2 { margin: 0; font-size: var(--fs-section); letter-spacing: -0.03em; font-weight: var(--fw-heading); color: var(--dark); }
.cat-clubs-row { align-items: stretch; }
.cat-club { display: flex; flex-direction: column; padding: 18px; border: 1px solid var(--line); border-radius: var(--card-radius); background: var(--white); text-decoration: none; color: inherit; transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease; }
.cat-club:hover { transform: translateY(-3px); border-color: rgba(var(--primary-rgb), 0.3); box-shadow: 0 12px 30px -16px rgba(var(--dark-rgb), 0.18); }
.cat-club__logo { width: 56px; height: 56px; border-radius: var(--radius-tile); background: var(--light-bg); display: grid; place-items: center; font-size: 22px; font-weight: var(--fw-heading); color: var(--primary); margin-bottom: 12px; }
.cat-club h4 { margin: 0 0 4px; font-size: 16px; font-weight: var(--fw-title); letter-spacing: -0.02em; color: var(--dark); transition: color 0.16s ease; }
.cat-club:hover h4,
.cat-club:focus-visible h4 { color: var(--primary); }
.cat-club p { margin: 0; color: var(--muted); font-size: 13px; }
.cat-club__meta { margin-top: auto; padding-top: 12px; display: flex; gap: 12px; font-size: 12px; color: var(--muted); font-weight: var(--fw-heading); }

.cat-article { display: grid; grid-template-columns: minmax(0, 2fr) minmax(240px, 1fr); gap: var(--layout-gap); align-items: start; }
.cat-article__body { display: grid; gap: 16px; }
.cat-article__body p { margin: 0; color: #4a4a4f; font-size: 15px; line-height: 1.65; }
.cat-city-links { list-style: none; display: grid; gap: 4px; margin: 0; padding: 0; }
.cat-city-links a { display: inline-flex; align-items: center; min-height: 44px; color: var(--primary); font-size: 15px; line-height: 1.35; text-decoration: none; }
.cat-city-links a:hover { text-decoration: underline; }
.cat-article__aside { background: var(--light-bg); border-radius: var(--card-radius); padding: 26px; }
.cat-article__aside h4 { margin: 0 0 14px; font-size: 16px; font-weight: var(--fw-title); letter-spacing: -0.02em; }
.cat-related { display: flex; flex-wrap: wrap; gap: 8px; }
.cat-related a { padding: 9px 14px; border-radius: 999px; background: var(--white); border: 1px solid var(--line); font-size: 13px; font-weight: var(--fw-heading); color: var(--dark); text-decoration: none; transition: all 0.16s ease; }
.cat-related a:hover { border-color: var(--primary); color: var(--primary); }

.cat-faq { display: grid; gap: var(--layout-gap); }
.cat-faq details { background: var(--white); border: 1px solid var(--line); border-radius: var(--card-radius); overflow: hidden; }
.cat-faq summary { padding: 18px 22px; font-weight: var(--fw-title); cursor: pointer; font-size: 15px; letter-spacing: -0.01em; list-style: none; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.cat-faq summary::after { content: "+"; font-size: 22px; color: var(--primary); font-weight: var(--fw-heading); }
.cat-faq details[open] summary::after { content: "−"; }
.cat-faq details > div { padding: 0 22px 20px; color: var(--muted); font-size: 14px; line-height: 1.6; }

.cat-cta { background: linear-gradient(135deg, var(--primary) 0%, #e63946 60%, #ad2030 100%); border-radius: var(--card-radius); padding: 44px 48px; color: #fff; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 24px; align-items: center; }
.cat-cta h2 { margin: 0 0 6px; font-size: var(--fs-section); font-weight: var(--fw-heading); letter-spacing: -0.025em; }
.cat-cta p { margin: 0; color: rgba(255,255,255,0.85); font-size: 15px; max-width: 56ch; }
.cat-cta a { display: inline-flex; align-items: center; min-height: 44px; padding: 12px 22px; border-radius: 999px; background: #fff; color: var(--primary-dark); font-weight: var(--fw-title); text-decoration: none; white-space: nowrap; }

.cat-filter-dock { display: contents; }
.cat-filter-bar { display: none; }
.cat-filter-bar__row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
.cat-filter-bar__applied { list-style: none; display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; min-width: 0; }
.cat-filter-bar__applied li { display: inline-flex; align-items: center; padding: 2px 2px 2px 12px; border-radius: 999px; background: rgba(var(--primary-rgb), 0.1); color: var(--primary); }
.cat-filter-bar__applied li.is-fixed { padding-right: 12px; }
.cat-filter-bar__applied li span { font-size: 13px; font-weight: var(--fw-title); line-height: 1.25; }
.cat-filter-bar__applied button { width: 28px; height: 28px; padding: 0; border: 0; border-radius: 999px; background: transparent; color: inherit; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.cat-filter-bar__applied button svg { width: 14px; height: 14px; stroke: currentColor; stroke-width: var(--icon-stroke); fill: none; stroke-linecap: round; }
.cat-filter-bar__applied button:hover { color: var(--primary-dark); }
.cat-filter-bar__toggle { min-height: 44px; display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border: 1px solid var(--line); border-radius: 999px; background: var(--white); color: var(--dark); font: inherit; font-size: 14px; font-weight: var(--fw-ui); cursor: pointer; }
.cat-filter-bar__toggle:hover, .cat-filter-bar__toggle.is-open { border-color: var(--primary); color: var(--primary); }
.cat-filter-bar__toggle svg { width: 18px; height: 18px; stroke: currentColor; stroke-width: var(--icon-stroke); fill: none; stroke-linecap: round; stroke-linejoin: round; transition: transform 0.16s ease; }
.cat-filter-bar__toggle.is-open svg { transform: rotate(180deg); }
.cat-filter-bar__count { min-width: 22px; height: 22px; padding: 0 6px; border-radius: 999px; background: var(--primary); color: #fff; font-size: 12px; font-weight: var(--fw-title); line-height: 22px; text-align: center; }
@media (max-width: 960px) {
  .cat-hero .layout-container:has(.cat-hero__photo) { grid-template-columns: minmax(0, 1fr) 176px; }
  .cat-article { grid-template-columns: 1fr; }
  .cat-filter-bar { display: block; }
  .cat-filters { display: none; position: static; }
  .cat-filters.is-open { display: block; max-height: min(70vh, 720px); overflow: auto; border-color: rgba(var(--primary-rgb), 0.22); box-shadow: 0 16px 36px rgba(var(--primary-rgb), 0.16); }
  .cat-cta { grid-template-columns: 1fr; padding: var(--layout-block-gap) var(--layout-gap); }
}
@media (max-width: 767px) {
  .cat-child-nav__inner { gap: 6px; }
  .cat-child-nav__tile { min-height: 32px; padding: 3px 10px; font-size: 13px; line-height: 1.2; }
  .cat-hero.is-photo-stage {
    min-height: 360px;
    margin-top: calc(var(--header-h, 72px) * -1);
    padding-top: calc(var(--header-h, 72px) + 16px);
    padding-bottom: 28px;
    background:
      linear-gradient(color-mix(in srgb, var(--light-bg) 84%, transparent), color-mix(in srgb, var(--light-bg) 84%, transparent)),
      var(--stage-photo) 78% top / cover no-repeat;
  }
  .cat-hero.is-photo-stage .layout-container { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .cat-hero .layout-container:has(.cat-hero__photo) { grid-template-columns: 1fr; }
  .cat-hero__photo { display: none; }
  .cat-map-banner { grid-template-columns: 1fr; }
}
`;

function CityDirectionLink({
  citySlug,
  sport,
  className,
  current = false,
  children,
}: {
  citySlug: string;
  sport: CatalogSport;
  className: string;
  current?: boolean;
  children: ReactNode;
}) {
  const location = catalogSportLocation(citySlug, sport);
  const currentPage = current ? "page" as const : undefined;
  if (location.to === "/city/$slug/$sport/$child") {
    return (
      <Link to={location.to} params={location.params} className={className} aria-current={currentPage}>
        {children}
      </Link>
    );
  }
  return (
    <Link to={location.to} params={location.params} className={className} aria-current={currentPage}>
      {children}
    </Link>
  );
}

function CategoryPage() {
  const { slug } = Route.useParams();
  const { ratings, prices, place, trainers, clubs } = Route.useLoaderData();
  const category = resolveParentCategory(slug);
  return <CategoryCatalogPage key={slug} category={category} ratings={ratings} prices={prices} place={place} trainers={trainers} clubs={clubs} />;
}

type CityCatalog = { slug: string; name: string; locative: string };

type CategoryCatalogPageProps = {
  category?: Category;
  parentCategory?: { slug: string; label: string };
  ratings?: Record<string, TrainerRatingSnapshot>;
  prices?: TrainerPriceMap;
  place?: CatalogPlace;
  cityCatalog?: CityCatalog;
  pageSport?: CatalogSport | null;
  sportSelection?: CatalogSport[];
  trainers?: PublishedTrainer[];
  clubs?: ClubRecord[];
};

function clubMatchesLocation(club: ClubRecord, selectedCities: string[], cityQuery: string) {
  const canonicalCity = resolveBelarusCity(cityQuery);
  const q = (canonicalCity ?? cityQuery).trim().toLowerCase().replaceAll("ё", "е");
  if (selectedCities.length === 0 && !q) return true;
  const cityLower = club.city.toLowerCase().replaceAll("ё", "е");
  const matchesQuick = selectedCities.some((city) => cityLower.includes(city.toLowerCase().replaceAll("ё", "е")));
  const matchesQuery = Boolean(q) && cityLower.includes(q);
  return matchesQuick || matchesQuery;
}

function clubMatchesSport(club: ClubRecord, sports: CatalogSport[], query: string) {
  return trainerMatchesSportSelection(
    {
      sportSlugs: club.sports.map((sport) => sport.slug),
      sportParents: club.sports.map((sport) => sport.parentSlug),
      tags: club.sports.map((sport) => sport.label),
    },
    sports,
    query,
  );
}

export function CategoryCatalogPage({
  category,
  parentCategory,
  ratings = {},
  prices = {},
  place = emptyCatalogPlace,
  cityCatalog,
  pageSport = null,
  sportSelection = [],
  trainers = [],
  clubs = [],
}: CategoryCatalogPageProps) {
  const navigate = useNavigate();
  const allTrainers = useMemo(
    () => cityCatalog
      ? trainers.map((trainer) => toCategoryCard(trainer, ratings, prices))
      : category
        ? generateTrainers(category, trainers, ratings, prices)
        : [],
    [category, cityCatalog, ratings, prices, trainers],
  );
  const parentSlug = parentCategory?.slug ?? category?.slug ?? "";
  const voice = category ? categoryVoice(category, parentCategory?.slug) : { keyword: "", po: true };
  const keyword = voice.keyword;
  const heroAliases = parentCategory && category
    ? (getSportTaxonomyChildInCategory(parentCategory.slug, category.slug)?.aliases ?? [])
    : [];
  const topLevelCategory = parentSlug ? getTopLevelSportCategory(parentSlug) : undefined;
  const heroImage = pageSport
    ? getParentCategoryFeaturedImage(pageSport.parentSlug)
    : cityCatalog
      ? undefined
      : getParentCategoryFeaturedImage(parentSlug);
  const navChildren = topLevelCategory?.children ?? [];
  const citySection = cityCatalog && pageSport
    ? catalogSportById(pageSport.level === 2 ? pageSport.parentSlug : pageSport.slug)
    : null;
  const cityChildren = citySection ? catalogCategorySports(citySection.slug) : [];
  const cityRail = Boolean(cityCatalog && citySection && cityChildren.length > 0);
  const activeChildSlug = parentCategory && category ? category.slug : null;
  const categorySport = !cityCatalog && category
    ? parentCategory
      ? catalogSportById(`${parentCategory.slug}/${category.slug}`) ?? catalogSportById(category.slug)
      : catalogSportById(category.slug)
    : null;
  const crowdSport = pageSport ?? categorySport;
  const findVoice = crowdSport ? catalogFindVoice(crowdSport) : null;
  const stagePhoto = !cityCatalog && !parentCategory
    ? LOCAL_STAGE_PHOTO[category?.slug ?? ""] ?? ""
    : "";
  const heroLead = category
    ? categoryHeroLead(
        keyword,
        parentCategory ? [] : categoryTopicLabels(category),
        heroAliases,
        voice.po,
        crowdSport ? sportCrowdPhrase(crowdSport) : undefined,
      )
    : "";

  const [selectedSports, setSelectedSports] = useState<CatalogSport[]>(() =>
    pageSport ? [pageSport] : sportSelection.length > 0 ? sportSelection : categorySport ? [categorySport] : [],
  );
  const [sportQuery, setSportQuery] = useState("");
  const [sportFocused, setSportFocused] = useState(false);
  const skipSportBlur = useRef(false);
  const hintParentSlug = topLevelCategory?.slug
    ?? (pageSport ? (pageSport.level === 2 ? pageSport.parentSlug : pageSport.slug) : "");
  const localSports = useMemo(
    () => (hintParentSlug ? catalogCategorySports(hintParentSlug) : []),
    [hintParentSlug],
  );
  const sportSuggestions = useMemo(() => {
    if (sportQuery.trim()) return filterCatalogSports(sportQuery, 8);
    if (!cityCatalog || cityRail) return [];
    if (localSports.length > 0) return localSports;
    return filterCatalogSports("", 5);
  }, [cityCatalog, cityRail, sportQuery, localSports]);
  const [selectedCities, setSelectedCities] = useState<string[]>(() =>
    cityCatalog ? [cityCatalog.name] : catalogFilterCities(place),
  );
  const [cityQuery, setCityQuery] = useState(cityCatalog ? "" : place.query);
  const [cityFocused, setCityFocused] = useState(false);
  const [placeNote, setPlaceNote] = useState<"detected" | "saved" | null>(
    place.source === "detected" || place.source === "saved" ? place.source : null,
  );
  const citySuggestions = useMemo(() => {
    const found = filterBelarusCities(cityQuery);
    if (!cityQuery.trim()) return found.slice(0, 5);
    return found;
  }, [cityQuery]);

  useEffect(() => {
    const siteHeader = document.querySelector<HTMLElement>("#site-header");
    const syncHeaderClearance = () => {
      if (siteHeader) {
        document.documentElement.style.setProperty(
          "--header-clearance",
          `${siteHeader.offsetHeight}px`,
        );
      }
    };
    syncHeaderClearance();
    window.addEventListener("resize", syncHeaderClearance);
    return () => {
      window.removeEventListener("resize", syncHeaderClearance);
    };
  }, []);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterDockRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!filtersOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (!filterDockRef.current?.contains(event.target as Node)) setFiltersOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFiltersOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [filtersOpen]);
  const [audience, setAudience] = useState<"self" | "child" | null>(null);
  const [formats, setFormats] = useState<Array<"individual" | "group" | "online" | "offline">>([]);
  const [minExperience, setMinExperience] = useState<number | null>(null);
  const [sort, setSort] = useState<CatalogFilterMemory["sort"]>("popular");
  const seek: "trainer" | "club" = "trainer";
  const filtersRef = useRef<CatalogFilterMemory>(emptyCatalogFilters);
  const rememberFilters = (patch: Partial<CatalogFilterMemory>) => {
    const next = { ...filtersRef.current, ...patch };
    filtersRef.current = next;
    writeCatalogFilters(next);
  };
  useEffect(() => {
    const saved = readCatalogFilters();
    filtersRef.current = saved;
    setAudience(saved.audience);
    setFormats(saved.formats);
    setMinExperience(saved.experience);
    setSort(saved.sort);
  }, []);
  const priceBounds = useMemo(() => {
    if (!allTrainers.length) return { min: 0, max: 100 };
    const prices = allTrainers.flatMap((trainer) => (trainer.price == null ? [] : [trainer.price]));
    if (prices.length === 0) return { min: 0, max: 100 };
    return { min: Math.floor(Math.min(...prices)), max: Math.ceil(Math.max(...prices)) };
  }, [allTrainers]);
  const [priceMin, setPriceMin] = useState<number>(priceBounds.min);
  const [priceMax, setPriceMax] = useState<number>(priceBounds.max);
  useEffect(() => {
    const saved = filtersRef.current.price;
    if (!saved) {
      setPriceMin(priceBounds.min);
      setPriceMax(priceBounds.max);
      return;
    }
    const min = Math.min(Math.max(saved.min, priceBounds.min), Math.max(priceBounds.min, priceBounds.max - 1));
    const max = Math.max(Math.min(saved.max, priceBounds.max), min + 1);
    setPriceMin(min);
    setPriceMax(Math.min(max, priceBounds.max));
  }, [priceBounds.min, priceBounds.max]);
  const commitPrice = (min: number, max: number) => {
    setPriceMin(min);
    setPriceMax(max);
    const full = min <= priceBounds.min && max >= priceBounds.max;
    rememberFilters({ price: full ? null : { min, max } });
  };

  const locationSummary = useMemo(() => {
    const parts = [...selectedCities];
    const q = cityQuery.trim();
    if (q && !parts.includes(q)) parts.push(q);
    return parts.join(", ");
  }, [selectedCities, cityQuery]);

  const mapCitySlug = useMemo(() => {
    if (cityCatalog) return cityCatalog.slug;
    const names = [...selectedCities];
    const typed = cityQuery.trim();
    if (typed) {
      const resolved = resolveBelarusCity(typed) ?? typed;
      const folded = resolved.toLowerCase().replaceAll("ё", "е");
      if (!names.some((name) => name.toLowerCase().replaceAll("ё", "е") === folded)) names.push(resolved);
    }
    const slugs = [...new Set(names.flatMap((name) => {
      const slug = cityCatalogSlug(resolveBelarusCity(name) ?? name);
      return slug ? [slug] : [];
    }))];
    return slugs.length === 1 ? slugs[0] : undefined;
  }, [cityCatalog, selectedCities, cityQuery]);

  const directionSport = pageSport ?? categorySport;
  const directionCities = useMemo(() => {
    if (!directionSport) return [];
    return linkedSportCities(
      trainers.map((trainer) => ({
        city: trainer.city.label,
        sportSlugs: trainer.sports.map((sport) => sport.slug),
        sportParents: trainer.sports.map((sport) => sport.parentSlug),
      })),
      directionSport,
      mapCitySlug,
    );
  }, [directionSport, mapCitySlug, trainers]);
  const directionAbout = category?.about.length
    ? category.about
    : directionSport
      ? categoryAbout(
          directionSport.level === 1 ? directionSport.slug : directionSport.parentSlug,
          directionSport.level === 2 ? directionSport.slug : undefined,
        )
      : [];

  const filtered = useMemo(() => {
    let list = allTrainers.filter((t) => {
      const canonicalCity = resolveBelarusCity(cityQuery);
      const q = (canonicalCity ?? cityQuery).trim().toLowerCase().replaceAll("ё", "е");
      const hasLocationFilter = selectedCities.length > 0 || q;
      if (hasLocationFilter) {
        const cityLower = t.city.toLowerCase().replaceAll("ё", "е");
        const matchesQuick = selectedCities.some((city) => cityLower.includes(city.toLowerCase().replaceAll("ё", "е")));
        const matchesQuery = q && cityLower.includes(q);
        if (!matchesQuick && !matchesQuery) return false;
      }
      if (audience === "self" && !matchesCatalogAudience(t.audiences, "self")) return false;
      if (audience === "child" && !matchesCatalogAudience(t.audiences, "child")) return false;
      if (formats.length > 0 && t.formats.length > 0 && !t.formats.some((item) => formats.includes(item))) return false;
      const priceNarrowed = priceMin > priceBounds.min || priceMax < priceBounds.max;
      if (priceNarrowed && (t.price == null || t.price < priceMin || t.price > priceMax)) return false;
      if (minExperience != null && t.experience < minExperience) return false;
      if (!trainerMatchesSportSelection(t, selectedSports, sportQuery)) return false;
      return true;
    });
    if (sort === "price-asc") list = [...list].sort((a, b) => compareTrainerPrice(a.price, b.price, "asc"));
    else if (sort === "price-desc") list = [...list].sort((a, b) => compareTrainerPrice(a.price, b.price, "desc"));
    else if (sort === "rating") list = [...list].sort(compareByRating);
    else if (sort === "reviews") list = [...list].sort(compareByReviews);
    else list = [...list].sort(compareByPopularity);
    return list;
  }, [allTrainers, selectedCities, cityQuery, audience, formats, priceMin, priceMax, minExperience, sort, selectedSports, sportQuery]);

  const clubsInScope = useMemo(() => {
    const pageSlug = category?.slug ?? "";
    const onThisPage = pageSlug
      ? clubs.filter((club) => club.sports.some((sport) => sport.slug === pageSlug || sport.parentSlug === pageSlug))
      : clubs;
    return onThisPage.filter(
      (club) => clubMatchesLocation(club, selectedCities, cityQuery) && clubMatchesSport(club, selectedSports, sportQuery),
    );
  }, [category?.slug, clubs, selectedCities, cityQuery, selectedSports, sportQuery]);
  const filteredClubs = useMemo(() => {
    const priceNarrowed = priceMin > priceBounds.min || priceMax < priceBounds.max;
    let list = clubsInScope.filter((club) => {
      if (audience === "self" && !matchesCatalogAudience(club.audiences, "self")) return false;
      if (audience === "child" && !matchesCatalogAudience(club.audiences, "child")) return false;
      const clubFormats = formats.filter((item) => item === "individual" || item === "group");
      if (clubFormats.length > 0 && club.formats.length > 0 && !club.formats.some((item) => clubFormats.includes(item))) return false;
      if (priceNarrowed && (club.priceFrom == null || club.priceFrom < priceMin || club.priceFrom > priceMax)) return false;
      return true;
    });
    if (sort === "price-asc") list = [...list].sort((a, b) => compareTrainerPrice(a.priceFrom, b.priceFrom, "asc"));
    else if (sort === "price-desc") list = [...list].sort((a, b) => compareTrainerPrice(a.priceFrom, b.priceFrom, "desc"));
    else list = [...list].sort((a, b) => a.name.localeCompare(b.name, "ru"));
    return list;
  }, [audience, clubsInScope, formats, priceBounds.max, priceBounds.min, priceMax, priceMin, sort]);

  const cityPills = useMemo(
    () => leadCityNames(selectedCities, listCityCatalogPages().slice(0, 5).map((city) => city.name)),
    [selectedCities],
  );
  const sportPills = useMemo(() => {
    const hints = localSports.length > 0 ? localSports : filterCatalogSports("", 5);
    const known = new Set(hints.map((sport) => sport.id));
    return [...selectedSports.filter((sport) => !known.has(sport.id)), ...hints];
  }, [selectedSports, localSports]);
  const committedPlace = useRef({ cities: place.cities, query: place.query });
  const skipCityBlur = useRef(false);
  const userTouchedPlace = useRef(false);

  const applyPlace = (cities: string[], query: string, origin: VisitorPlace["origin"] = "chosen") => {
    userTouchedPlace.current = true;
    const trimmed = query.trim();
    setSelectedCities(cities);
    setCityQuery(trimmed);
    committedPlace.current = { cities, query: trimmed };
    const empty = cities.length === 0 && trimmed.length === 0;
    writeVisitorPlace({ cities, query: trimmed, dismissed: empty, origin });
    setPlaceNote(empty ? null : origin === "detected" ? "detected" : "saved");
  };

  useEffect(() => {
    if (cityCatalog || place.source === "cleared" || place.cities.length > 0 || place.query.trim()) return;
    let cancel = false;
    void resolveSearchCity().then((city) => {
      if (cancel || userTouchedPlace.current) return;
      setSelectedCities((current) => (current.length === 1 && current[0] === city ? current : [city]));
      const saved = readVisitorPlaceCookie();
      const remembered = saved && !saved.dismissed && (saved.cities[0] === city || saved.query === city);
      if (remembered) setPlaceNote(saved.origin === "detected" ? "detected" : "saved");
    });
    return () => {
      cancel = true;
    };
  }, [cityCatalog, place.cities, place.query, place.source]);

  const openCity = (slug: string) => {
    if (pageSport) {
      void navigate(catalogSportLocation(slug, pageSport));
      return;
    }
    if (selectedSports.length > 1) {
      void navigate({
        to: "/city/$slug",
        params: { slug },
        search: { sports: selectedSports.map((sport) => sport.id).join(",") },
      });
      return;
    }
    void navigate({ to: "/city/$slug", params: { slug } });
  };

  const openCategory = (sport: CatalogSport) => {
    if (categorySport && sport.id === categorySport.id) return;
    if (sport.level === 1) {
      void navigate({ to: "/categories/$slug", params: { slug: sport.slug } });
      return;
    }
    void navigate({
      to: "/categories/$parentSlug/$childSlug",
      params: { parentSlug: sport.parentSlug, childSlug: sport.slug },
    });
  };

  const commitSports = (next: CatalogSport[]) => {
    if (!cityCatalog) {
      const added = next.find((sport) => sport.id !== categorySport?.id);
      if (added) openCategory(added);
      else setSelectedSports(categorySport ? [categorySport] : []);
      setSportQuery("");
      return;
    }
    const pageStillSelected = pageSport ? next.some((sport) => sport.id === pageSport.id) : false;
    if (pageSport && pageStillSelected) {
      setSelectedSports(next);
      setSportQuery("");
      return;
    }
    const rest = pageSport ? next.filter((sport) => sport.id !== pageSport.id) : next;
    if (rest.length === 1) {
      void navigate(catalogSportLocation(cityCatalog.slug, rest[0]));
      return;
    }
    if (rest.length === 0) {
      void navigate({ to: "/city/$slug", params: { slug: cityCatalog.slug } });
      return;
    }
    void navigate({
      to: "/city/$slug",
      params: { slug: cityCatalog.slug },
      search: { sports: rest.map((sport) => sport.id).join(",") },
    });
  };

  const toggleSport = (sport: CatalogSport) => {
    const exists = selectedSports.some((item) => item.id === sport.id);
    const next = exists
      ? selectedSports.filter((item) => item.id !== sport.id)
      : [...selectedSports, sport];
    commitSports(next);
  };

  const priceNarrowed = priceMin > priceBounds.min || priceMax < priceBounds.max;
  const experiencePills = [
    { years: 1, label: "от 1 года" },
    { years: 3, label: "от 3 лет" },
    { years: 5, label: "от 5 лет" },
    { years: 10, label: "от 10 лет" },
  ];
  const chooseAllBelarus = () => {
    writeVisitorPlace({ cities: [], query: "", dismissed: true, origin: "chosen" });
    if (!cityCatalog) {
      applyPlace([], "");
      return;
    }
    const sport = pageSport ?? null;
    if (sport?.level === 2) {
      void navigate({
        to: "/categories/$parentSlug/$childSlug",
        params: { parentSlug: sport.parentSlug, childSlug: sport.slug },
      });
      return;
    }
    if (sport?.level === 1) {
      void navigate({ to: "/categories/$slug", params: { slug: sport.slug } });
      return;
    }
    void navigate({ to: "/map", search: { city: MAP_ALL_CITIES } });
  };

  const typedCity = cityQuery.trim();
  const countryWide = selectedCities.length === 0 && typedCity.length === 0;
  const appliedFilters = [
    ...selectedSports
      .filter((sport) => {
        if (!cityCatalog) return sport.id !== categorySport?.id;
        return !(cityRail && pageSport && sport.id === pageSport.id);
      })
      .map((sport) => ({ key: `sport:${sport.id}`, label: sport.label })),
    ...(countryWide ? [{ key: "city:all", label: "Вся Беларусь" }] : []),
    ...selectedCities.map((city) => ({ key: `city:${city}`, label: city })),
    ...(typedCity && !selectedCities.some((city) => city.toLowerCase().replaceAll("ё", "е") === typedCity.toLowerCase().replaceAll("ё", "е"))
      ? [{ key: "city:query", label: typedCity }]
      : []),
    ...(audience === "self" ? [{ key: "audience", label: "для себя" }] : []),
    ...(audience === "child" ? [{ key: "audience", label: "для ребёнка" }] : []),
    ...formats.flatMap((id) => {
      const label = TRAINER_FORMAT_OPTIONS.find((option) => option.id === id)?.label;
      return label ? [{ key: `format:${id}`, label }] : [];
    }),
    ...(minExperience == null ? [] : experiencePills.flatMap((option) => (
      option.years === minExperience ? [{ key: `exp:${option.years}`, label: option.label }] : []
    ))),
    ...(priceNarrowed ? [{ key: "price", label: `от ${priceMin} до ${priceMax} BYN` }] : []),
  ];
  const removeApplied = (key: string) => {
    if (key.startsWith("sport:")) {
      const sport = selectedSports.find((item) => item.id === key.slice("sport:".length));
      if (sport) toggleSport(sport);
      return;
    }
    if (key === "city:query") {
      applyPlace(selectedCities, "");
      return;
    }
    if (key === "city:all") return;
    if (key.startsWith("city:")) {
      const city = key.slice("city:".length);
      if (cityCatalog && selectedCities.length === 1 && selectedCities[0] === city) {
        chooseAllBelarus();
        return;
      }
      applyPlace(selectedCities.filter((item) => item !== city), cityQuery);
      return;
    }
    if (key === "audience") {
      setAudience(null);
      rememberFilters({ audience: null });
      return;
    }
    if (key === "price") {
      commitPrice(priceBounds.min, priceBounds.max);
      return;
    }
    if (key.startsWith("exp:")) {
      setMinExperience(null);
      rememberFilters({ experience: null });
      return;
    }
    if (key.startsWith("format:")) {
      const id = key.slice("format:".length);
      const next = formats.filter((item) => item !== id);
      setFormats(next);
      rememberFilters({ formats: next });
    }
  };

  const reset = () => {
    userTouchedPlace.current = true;
    filtersRef.current = emptyCatalogFilters;
    clearCatalogFilters();
    setAudience(null);
    setFormats([]);
    setPriceMin(priceBounds.min);
    setPriceMax(priceBounds.max);
    setMinExperience(null);
    setSort("popular");
    setSportQuery("");
    if (cityCatalog) {
      setSelectedCities([cityCatalog.name]);
      setCityQuery("");
      setPlaceNote(null);
      if (pageSport || selectedSports.length > 0) {
        void navigate({ to: "/city/$slug", params: { slug: cityCatalog.slug } });
      } else {
        setSelectedSports([]);
      }
      return;
    }
    setSelectedSports(categorySport ? [categorySport] : []);
    setSelectedCities([]);
    setCityQuery("");
    writeVisitorPlace({ cities: [], query: "", dismissed: true, origin: "chosen" });
    setPlaceNote(null);
  };

  const mapSports = selectedSports.map((sport) => sport.id).join(",") || undefined;
  const mapDirection = parentCategory?.slug
    ?? (!cityCatalog && category ? category.slug : undefined)
    ?? (pageSport ? (pageSport.level === 1 ? pageSport.slug : pageSport.parentSlug) : undefined)
    ?? (selectedSports.length > 0
      ? [...new Set(selectedSports.map((sport) => sport.level === 1 ? sport.slug : sport.parentSlug))].join(",")
      : undefined);

  return (
    <div className="page-shell cat-page">
      <style dangerouslySetInnerHTML={{ __html: PAGE_CSS }} />
      <SiteHeader />

      <main>
        <section
          className={stagePhoto ? "cat-hero is-photo-stage" : "cat-hero"}
          style={stagePhoto ? { "--stage-photo": `url("${stagePhoto}")` } as CSSProperties : undefined}
        >
          <div className="layout-container">
            <div className="cat-hero__copy">
              <div className="cat-hero__head">
                <nav className="cat-hero__crumbs" aria-label="breadcrumbs">
                  <Link to="/" activeOptions={{ exact: true }}>Главная</Link>
                  <span aria-hidden="true">/</span>
                  {cityCatalog ? (
                    pageSport ? (
                      <>
                        <Link to="/city/$slug" params={{ slug: cityCatalog.slug }}>{cityCatalog.name}</Link>
                        <span aria-hidden="true">/</span>
                        <span className="is-current" aria-current="page">{pageSport.label}</span>
                      </>
                    ) : (
                      <span className="is-current" aria-current="page">{cityCatalog.name}</span>
                    )
                  ) : (
                    <>
                      <Link to="/categories" activeOptions={{ exact: true }}>Категории</Link>
                      <span aria-hidden="true">/</span>
                      {parentCategory ? (
                        <>
                          <CategoryLink
                            route={{ parentSlug: parentCategory.slug }}
                            activeOptions={{ exact: true }}
                          >
                            {parentCategory.label}
                          </CategoryLink>
                          <span aria-hidden="true">/</span>
                        </>
                      ) : null}
                      <span className="is-current" aria-current="page">
                        {category?.title}
                      </span>
                    </>
                  )}
                </nav>
                <h1 className="cat-hero__title">
                  {pageSport && cityCatalog && findVoice ? (
                    <>Найти {findVoice.who}{findVoice.keyword ? <> {findVoice.po ? "по " : ""}<em>{findVoice.keyword}</em></> : null} в {cityCatalog.locative}</>
                  ) : cityCatalog ? (
                    <>Найти тренера в <em>{cityCatalog.locative}</em></>
                  ) : findVoice ? (
                    <>Найти {findVoice.who}{findVoice.keyword ? <> {findVoice.po ? "по " : ""}<em>{findVoice.keyword}</em></> : null}</>
                  ) : (
                    <>Найти тренера {voice.po ? "по " : ""}<em>{keyword}</em></>
                  )}
                </h1>
              </div>
              <p className="cat-hero__lead">
                {pageSport && cityCatalog && findVoice
                  ? `${sportCrowdPhrase(pageSport)} в ${cityCatalog.locative}. Подбор по цене и формату — индивидуально или в группе, для взрослых и детей.`
                  : cityCatalog
                    ? `Тренеры в ${cityCatalog.locative} по всем видам спорта. Подбор по направлению, цене и формату — индивидуально или в группе, для взрослых и детей.`
                    : heroLead}
                {" "}
                <Link
                  to="/map"
                  search={{ sports: mapSports ?? mapDirection, city: mapCitySlug }}
                  target="_blank"
                  rel="noreferrer"
                >
                  Открыть на карте
                </Link>
              </p>
              {!cityCatalog && category && (category.stats.trainers || category.stats.clubs || category.stats.avgPrice || category.stats.avgRating) ? (
              <div className="cat-hero__stats">
                <span className="cat-hero__stat">
                  Тренеры:
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="8" r="3.2" />
                    <path d="M5.5 19.5v-.8a4.2 4.2 0 0 1 4.2-4.2h4.6a4.2 4.2 0 0 1 4.2 4.2v.8" />
                  </svg>
                  <b>{category.stats.trainers}</b>
                </span>
                <span className="cat-hero__stat">
                  Клубы:
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 21V6.5L12 3l8 3.5V21" />
                    <path d="M4 21h16" />
                    <path d="M9 21v-5h6v5" />
                    <path d="M9 9h.01M15 9h.01M9 13h.01M15 13h.01" />
                  </svg>
                  <b>{category.stats.clubs}</b>
                </span>
                <span className="cat-hero__stat">
                  Цена:
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 12V5h7l9 9-7 7-9-9z" />
                    <circle cx="8.5" cy="8.5" r="1.1" />
                  </svg>
                  <b>{category.stats.avgPrice} BYN</b>
                </span>
                <span className="cat-hero__stat">
                  Рейтинг:
                  <svg className="is-star" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 2l2.9 6.9 7.4.6-5.6 4.9 1.7 7.2L12 18.8 5.6 22.6l1.7-7.2L1.7 9.5l7.4-.6L12 2z" />
                  </svg>
                  <b>{category.stats.avgRating}</b>
                </span>
              </div>
              ) : null}
              {cityRail && cityCatalog && citySection ? (
                <nav className="cat-child-nav" aria-label="Направления категории">
                  <div className="cat-child-nav__inner">
                    <CityDirectionLink
                      citySlug={cityCatalog.slug}
                      sport={citySection}
                      className={`cat-child-nav__tile${pageSport?.id === citySection.id ? " is-active" : ""}`}
                      current={pageSport?.id === citySection.id}
                    >
                      Все направления
                    </CityDirectionLink>
                    {cityChildren.map((child) => (
                      <CityDirectionLink
                        key={child.id}
                        citySlug={cityCatalog.slug}
                        sport={child}
                        className={`cat-child-nav__tile${pageSport?.id === child.id ? " is-active" : ""}`}
                        current={pageSport?.id === child.id}
                      >
                        {child.label}
                      </CityDirectionLink>
                    ))}
                  </div>
                </nav>
              ) : null}
              {!cityCatalog && navChildren.length > 0 ? (
                <nav className="cat-child-nav" aria-label="Направления категории">
                  <div className="cat-child-nav__inner">
                    <CategoryLink
                      route={{ parentSlug }}
                      className={`cat-child-nav__tile${activeChildSlug === null ? " is-active" : ""}`}
                      aria-current={activeChildSlug === null ? "page" : undefined}
                    >
                      Все направления
                    </CategoryLink>
                    {navChildren.map((child) => (
                      <CategoryLink
                        key={child.slug}
                        route={{ parentSlug, childSlug: child.slug }}
                        className={`cat-child-nav__tile${activeChildSlug === child.slug ? " is-active" : ""}`}
                        aria-current={activeChildSlug === child.slug ? "page" : undefined}
                      >
                        {child.label}
                      </CategoryLink>
                    ))}
                  </div>
                </nav>
              ) : null}
            </div>
            {heroImage && !stagePhoto ? (
              <img
                className="cat-hero__photo"
                src={heroImage}
                alt={pageSport?.label ?? topLevelCategory?.label ?? category?.title ?? ""}
                width={1024}
                height={1024}
              />
            ) : null}
          </div>
        </section>

        <div className="layout-with-sidebar cat-body">
          <div className="cat-filter-dock" ref={filterDockRef}>
          <div className="cat-filter-bar">
            <div className="cat-filter-bar__row">
              <button
                type="button"
                className={`cat-filter-bar__toggle${filtersOpen ? " is-open" : ""}`}
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen((open) => !open)}
              >
                Фильтры
                {appliedFilters.length > 0 ? <span className="cat-filter-bar__count">{appliedFilters.length}</span> : null}
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              {appliedFilters.length > 0 ? (
                <ul className="cat-filter-bar__applied" aria-label="Отмеченные фильтры">
                  {appliedFilters.map((item) => (
                    <li key={item.key} className={item.key === "city:all" ? "is-fixed" : undefined}>
                      <span>{item.label}</span>
                      {item.key === "city:all" ? null : (
                        <button type="button" aria-label={`Убрать ${item.label}`} onClick={() => removeApplied(item.key)}>
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M6 6l12 12M18 6L6 18" />
                          </svg>
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
          <aside className={`cat-filters${filtersOpen ? " is-open" : ""}`}>
            <div className="cat-filter">
              <h2 className="cat-filter__title">Ищу тренера</h2>
              <div className="cat-filter__opts">
                {(
                  [
                    { v: "self" as const, l: "для себя" },
                    { v: "child" as const, l: "для ребёнка" },
                  ]
                ).map((option) => (
                  <button
                    key={option.v}
                    type="button"
                    className={`cat-pill${audience === option.v ? " is-active" : ""}`}
                    aria-pressed={audience === option.v}
                    onClick={() => {
                      const next = audience === option.v ? null : option.v;
                      setAudience(next);
                      rememberFilters({ audience: next });
                    }}
                  >
                    {option.l}
                  </button>
                ))}
              </div>
            </div>
            {cityCatalog || category ? (
            <div className="cat-filter">
              <h2 className="cat-filter__title">Вид спорта</h2>
              <div className="cat-city-field">
                <input
                  type="text"
                  className="cat-city-input"
                  placeholder="Начните вводить название"
                  value={sportQuery}
                  onChange={(e) => setSportQuery(e.target.value)}
                  onFocus={() => setSportFocused(true)}
                  onBlur={() => {
                    setSportFocused(false);
                    if (skipSportBlur.current) {
                      skipSportBlur.current = false;
                      return;
                    }
                    const exact = catalogSportByName(sportQuery);
                    if (exact && cityCatalog && cityRail) {
                      void navigate(catalogSportLocation(cityCatalog.slug, exact));
                      return;
                    }
                    if (exact && !selectedSports.some((sport) => sport.id === exact.id)) toggleSport(exact);
                    else setSportQuery((current) => current.trim());
                  }}
                  autoComplete="off"
                  aria-label="Вид спорта"
                />
                {sportQuery ? (
                  <button
                    type="button"
                    className="cat-city-clear"
                    aria-label="Очистить"
                    onClick={() => setSportQuery("")}
                  >
                    ×
                  </button>
                ) : null}
              </div>
              {sportFocused && sportSuggestions.length > 0 ? (
                <ul className="cat-city-suggest" aria-label="Подсказки видов спорта">
                  {sportSuggestions.map((sport) => (
                    <li key={sport.id}>
                      <button
                        type="button"
                        onMouseDown={(event) => {
                          event.preventDefault();
                          skipSportBlur.current = true;
                        }}
                        onClick={() => {
                          setSportQuery("");
                          if (!cityCatalog) {
                            openCategory(sport);
                            return;
                          }
                          if (cityRail) {
                            void navigate(catalogSportLocation(cityCatalog.slug, sport));
                            return;
                          }
                          if (!selectedSports.some((item) => item.id === sport.id)) toggleSport(sport);
                        }}
                      >
                        {sport.label}
                        {sport.level === 2 ? <span className="cat-sport-hint">{sport.parentLabel}</span> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {cityCatalog && !cityRail ? (
              <div className="cat-city-quick" role="group" aria-label="Виды спорта">
                {sportPills.map((sport) => {
                  const active = selectedSports.some((item) => item.id === sport.id);
                  const className = `cat-pill${active ? " is-active" : ""}`;
                  const location = catalogSportLocation(cityCatalog.slug, sport);
                  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    const onlyThis = !active && selectedSports.length === 0 && !pageSport;
                    if (onlyThis) return;
                    event.preventDefault();
                    toggleSport(sport);
                  };
                  const current = pageSport?.id === sport.id ? "page" as const : undefined;
                  if (location.to === "/city/$slug/$sport/$child") {
                    return (
                      <Link
                        key={sport.id}
                        to={location.to}
                        params={location.params}
                        className={className}
                        aria-pressed={active}
                        aria-current={current}
                        onClick={onClick}
                      >
                        {sport.label}
                      </Link>
                    );
                  }
                  return (
                    <Link
                      key={sport.id}
                      to={location.to}
                      params={location.params}
                      className={className}
                      aria-pressed={active}
                      aria-current={current}
                      onClick={onClick}
                    >
                      {sport.label}
                    </Link>
                  );
                })}
              </div>
              ) : null}
            </div>
            ) : null}
            <div className="cat-filter">
              <h2 className="cat-filter__title">Город или населённый пункт</h2>
              <div className="cat-city-field">
                <input
                  type="text"
                  className="cat-city-input"
                  placeholder="Начните вводить название"
                  value={cityQuery}
                  onChange={(e) => setCityQuery(e.target.value)}
                  onFocus={() => setCityFocused(true)}
                  onBlur={() => {
                    setCityFocused(false);
                    if (skipCityBlur.current) {
                      skipCityBlur.current = false;
                      return;
                    }
                    const trimmed = resolveBelarusCity(cityQuery) ?? cityQuery.trim();
                    const committed = committedPlace.current;
                    const sameCities =
                      selectedCities.length === committed.cities.length &&
                      selectedCities.every((city, index) => city === committed.cities[index]);
                    if (sameCities && trimmed === committed.query) {
                      if (trimmed !== cityQuery) setCityQuery(trimmed);
                      return;
                    }
                    applyPlace(selectedCities, trimmed);
                  }}
                  autoComplete="off"
                  aria-label="Город или населённый пункт"
                />
                {cityQuery ? (
                  <button
                    type="button"
                    className="cat-city-clear"
                    aria-label="Очистить"
                    onClick={() => applyPlace(selectedCities, "")}
                  >
                    ×
                  </button>
                ) : null}
              </div>
              {cityFocused && citySuggestions.length > 0 ? (
                <ul className="cat-city-suggest" aria-label="Подсказки">
                  {citySuggestions.map((name) => (
                    <li key={name}>
                      <button
                        type="button"
                        onMouseDown={(event) => {
                          event.preventDefault();
                          skipCityBlur.current = true;
                        }}
                        onClick={() => {
                          const nextSlug = cityCatalogSlug(name);
                          if (
                            cityCatalog &&
                            nextSlug &&
                            nextSlug !== cityCatalog.slug &&
                            !selectedCities.includes(name)
                          ) {
                            openCity(nextSlug);
                            return;
                          }
                          applyPlace(
                            selectedCities.includes(name) ? selectedCities : [...selectedCities, name],
                            "",
                          );
                        }}
                      >
                        {name}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="cat-city-quick" role="group" aria-label="Крупные города">
                <button
                  type="button"
                  className={`cat-pill${countryWide ? " is-active" : ""}`}
                  aria-pressed={countryWide}
                  onClick={chooseAllBelarus}
                >
                  Вся Беларусь
                </button>
                {cityPills.map((city) => (
                  <button
                    key={city}
                    type="button"
                    className={`cat-pill${selectedCities.includes(city) ? " is-active" : ""}`}
                    aria-pressed={selectedCities.includes(city)}
                    onClick={() => {
                      const nextSlug = cityCatalogSlug(city);
                      if (cityCatalog && nextSlug) {
                        if (nextSlug !== cityCatalog.slug) openCity(nextSlug);
                        return;
                      }
                      applyPlace(toggleFilterValue(selectedCities, city), cityQuery);
                    }}
                  >
                    {city}
                  </button>
                ))}
              </div>
              {placeNote === "detected" && (selectedCities.length > 0 || cityQuery.trim()) ? (
                <p className="cat-place-note">Определили по IP и запомнили</p>
              ) : null}
            </div>
            <div className="cat-filter">
              <h2 className="cat-filter__title">Формат</h2>
              <div className="cat-filter__opts">
                {TRAINER_FORMAT_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={`cat-pill${formats.includes(option.id) ? " is-active" : ""}`}
                    aria-pressed={formats.includes(option.id)}
                    onClick={() => {
                      const next = toggleFilterValue(formats, option.id);
                      setFormats(next);
                      rememberFilters({ formats: next });
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="cat-filter">
              <h2 className="cat-filter__title">Цена, BYN</h2>
              <div className="cat-price__values">
                <div>
                  <span>от</span>
                  <b>{priceMin}</b>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span>до</span>
                  <b>{priceMax}</b>
                </div>
              </div>
              <div className="cat-price__slider">
                <div className="cat-price__track" />
                <div
                  className="cat-price__fill"
                  style={{
                    left: `${((priceMin - priceBounds.min) / Math.max(1, priceBounds.max - priceBounds.min)) * 100}%`,
                    right: `${100 - ((priceMax - priceBounds.min) / Math.max(1, priceBounds.max - priceBounds.min)) * 100}%`,
                  }}
                />
                <input
                  type="range"
                  min={priceBounds.min}
                  max={priceBounds.max}
                  value={priceMin}
                  onChange={(e) => commitPrice(Math.min(Number(e.target.value), priceMax - 1), priceMax)}
                  style={{ zIndex: priceMin > priceBounds.max - 10 ? 5 : 3 }}
                />
                <input
                  type="range"
                  min={priceBounds.min}
                  max={priceBounds.max}
                  value={priceMax}
                  onChange={(e) => commitPrice(priceMin, Math.max(Number(e.target.value), priceMin + 1))}
                  style={{ zIndex: 4 }}
                />
              </div>
              <div className="cat-price__bounds">
                <span>{priceBounds.min} BYN</span>
                <span>{priceBounds.max} BYN</span>
              </div>
            </div>
            {seek === "trainer" ? <div className="cat-filter">
              <h2 className="cat-filter__title">Опыт</h2>
              <div className="cat-filter__opts">
                {experiencePills.map((option) => (
                  <button
                    key={option.years}
                    type="button"
                    className={`cat-pill${minExperience === option.years ? " is-active" : ""}`}
                    aria-pressed={minExperience === option.years}
                    onClick={() => {
                      const next = minExperience === option.years ? null : option.years;
                      setMinExperience(next);
                      rememberFilters({ experience: next });
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div> : null}
            <button className="cat-filter__reset" onClick={reset}>
              Сбросить
            </button>
          </aside>
          </div>

          <div>
            <div className="cat-results__head">
              <div className="cat-results__count">
                {seek === "club" ? (
                  <>
                    <b>{filteredClubs.length}</b> {pluralRu(filteredClubs.length, "клуб", "клуба", "клубов")}
                  </>
                ) : (
                  <>
                    <b>{filtered.length}</b> {pluralRu(filtered.length, "тренер", "тренера", "тренеров")}
                  </>
                )}
                {locationSummary ? ` · ${locationSummary}` : countryWide ? " · вся Беларусь" : ""}
                {seek === "trainer" ? (
                  <>
                    {" "}
                    <Link
                      className="cat-results__map"
                      to="/map"
                      search={{ sports: mapSports ?? mapDirection, city: mapCitySlug }}
                      target="_blank"
                      rel="noreferrer"
                    >
                      (смотреть на карте)
                    </Link>
                  </>
                ) : null}
              </div>
              <label className="cat-results__sort">
                Сортировка:
                <select
                  value={seek === "club" && sort !== "price-asc" && sort !== "price-desc" ? "popular" : sort}
                  onChange={(e) => {
                  const next = e.target.value as CatalogFilterMemory["sort"];
                  setSort(next);
                  rememberFilters({ sort: next });
                }}>
                  {seek === "club" ? (
                    <>
                      <option value="popular">По названию</option>
                      <option value="price-asc">Сначала дешевле</option>
                      <option value="price-desc">Сначала дороже</option>
                    </>
                  ) : (
                    <>
                      <option value="popular">По рейтингу</option>
                      <option value="rating">По оценке</option>
                      <option value="reviews">По отзывам</option>
                      <option value="price-asc">Сначала дешевле</option>
                      <option value="price-desc">Сначала дороже</option>
                    </>
                  )}
                </select>
              </label>
            </div>

            {(seek === "club" ? ["club", "trainer"] : ["trainer", "club"]).map((block) => {
              const primary = block === seek;
              if (block === "club") {
                if (!primary && filteredClubs.length === 0) return null;
                return (
                  <section key="club" className={primary ? undefined : "cat-results__follow"}>
                    {primary ? null : <h2 className="cat-results__follow-title">Клубы, секции, школы</h2>}
                    {filteredClubs.length === 0 ? (
                      <div className="cat-empty">
                        <div className="cat-empty__icon">
                          <svg viewBox="0 0 24 24">
                            <circle cx="11" cy="11" r="7" />
                            <path d="M16 16l5 5" />
                            <path d="M8 11h6" />
                          </svg>
                        </div>
                        <h3>
                          {clubsInScope.length === 0
                            ? `Клубов${findVoice ? catalogFindRest(findVoice) : ""}${cityCatalog ? ` в ${cityCatalog.locative}` : ""} пока нет`
                            : "По вашим фильтрам ничего не нашлось"}
                        </h3>
                        <p>
                          {clubsInScope.length === 0
                            ? "Добавьте клуб, если его ещё нет в этом списке."
                            : "Попробуйте сбросить часть фильтров или выбрать другое направление."}
                        </p>
                        <div className="cat-empty__actions">
                          {clubsInScope.length === 0 ? (
                            <Link to="/join/club" className="cat-empty__btn cat-empty__btn--primary">
                              Добавить клуб
                            </Link>
                          ) : (
                            <button type="button" className="cat-empty__btn cat-empty__btn--primary" onClick={reset}>
                              Сбросить фильтры
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="cat-grid">
                        {filteredClubs.map((club) => (
                          <ClubCatalogCard key={club.slug} club={club} />
                        ))}
                      </div>
                    )}
                  </section>
                );
              }
              if (!primary && filtered.length === 0) return null;
              return (
                <section key="trainer" className={primary ? undefined : "cat-results__follow"}>
                  {primary ? null : <h2 className="cat-results__follow-title">Тренеры</h2>}
                  {filtered.length === 0 ? (
              <div className="cat-empty">
                <div className="cat-empty__icon">
                  <svg viewBox="0 0 24 24">
                    <circle cx="11" cy="11" r="7" />
                    <path d="M16 16l5 5" />
                    <path d="M8 11h6" />
                  </svg>
                </div>
                <h3>
                  {allTrainers.length === 0 || category?.isEmpty
                    ? pageSport && cityCatalog && findVoice
                      ? `${findVoice.none}${catalogFindRest(findVoice)} в ${cityCatalog.locative} пока нет`
                      : cityCatalog
                        ? `Тренеров в ${cityCatalog.locative} пока нет`
                        : findVoice
                          ? `${findVoice.none}${catalogFindRest(findVoice)} пока нет`
                          : `Тренеров ${voice.po ? `по ${keyword}` : keyword} пока нет`
                    : "По вашим фильтрам ничего не нашлось"}
                </h3>
                <p>
                  {allTrainers.length === 0 || category?.isEmpty
                    ? TRAINER_INVITE_LINE
                    : "Попробуйте сбросить часть фильтров, расширить ценовой диапазон или посмотреть похожие направления."}
                </p>
                <div className="cat-empty__actions">
                  {allTrainers.length === 0 || category?.isEmpty ? (
                    <Link to="/join/trainer" className="cat-empty__btn cat-empty__btn--primary">
                      Стать первым тренером
                    </Link>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="cat-empty__btn cat-empty__btn--primary"
                        onClick={reset}
                      >
                        Сбросить фильтры
                      </button>
                      <Link to="/" className="cat-empty__btn cat-empty__btn--ghost">
                        На главную
                      </Link>
                    </>
                  )}
                </div>
                {category ? <div className="cat-empty__suggest">
                  <h4>Похожие направления</h4>
                  <div className="cat-empty__chips">
                    {category.related.map((r) => (
                      <CategoryLink
                        key={`${r.parentSlug}-${r.childSlug ?? "root"}`}
                        route={r}
                        className="cat-empty__chip"
                      >
                        {r.label}
                      </CategoryLink>
                    ))}
                  </div>
                </div> : null}
              </div>
            ) : (
              <div className="cat-grid">
                {filtered.map((t) => (
                  <CatalogTrainerCard
                    key={t.slug}
                    trainer={t}
                    fromSport={selectedSports.length === 1 && selectedSports[0].level === 2 ? selectedSports[0].slug : undefined}
                  />
                ))}
              </div>
            )}
                  {primary || filtered.length > 0 ? (
                    <div className="cat-map-banner">
                      <div>
                        <h3>Посмотреть на карте</h3>
                        <p>Откройте карту, чтобы выбрать тренера рядом с домом или работой.</p>
                      </div>
                      <Link to="/map" search={{ sports: mapDirection, city: mapCitySlug }}>
                        Открыть карту
                      </Link>
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        </div>

        <div className="layout-container cat-extra">
          {directionAbout.length > 0 || directionCities.length > 0 ? (
          <section className="cat-block">
            <h2>О направлении</h2>
            <div className={category && category.related.length > 0 ? "cat-article" : "cat-article__body"}>
              <div className="cat-article__body">
                {directionAbout.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                {directionCities.length > 0 && directionSport ? (
                  <>
                    <p>
                      {mapCitySlug
                        ? "Тот же список есть и в других городах."
                        : directionSport && sportCrowdPhrase(directionSport).startsWith("Инструкторы")
                          ? "Инструкторы этого вида уже есть в нескольких городах."
                          : "Тренеры этого вида уже есть в нескольких городах."}
                    </p>
                    <ul className="cat-city-links">
                      {directionCities.map((city) => {
                        const location = catalogSportLocation(city.slug, directionSport);
                        const label = trainersInCityPhrase(directionSport, city);
                        if (location.to === "/city/$slug/$sport/$child") {
                          return (
                            <li key={city.slug}>
                              <Link to={location.to} params={location.params}>{label}</Link>
                            </li>
                          );
                        }
                        return (
                          <li key={city.slug}>
                            <Link to={location.to} params={location.params}>{label}</Link>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                ) : null}
              </div>
              {category && category.related.length > 0 ? (
              <aside className="cat-article__aside">
                <h4>Смежные направления</h4>
                <div className="cat-related">
                  {category.related.map((r) => (
                    <CategoryLink key={`${r.parentSlug}-${r.childSlug ?? "root"}`} route={r}>
                      {r.label}
                    </CategoryLink>
                  ))}
                </div>
              </aside>
              ) : null}
            </div>
          </section>
          ) : null}

          {category ? (
          <section className="cat-block">
            <h2>Частые вопросы</h2>
            <div className="cat-faq">
              {category.faq.map((f) => (
                <details key={f.q}>
                  <summary>{f.q}</summary>
                  <div>{f.a}</div>
                </details>
              ))}
            </div>
          </section>
          ) : null}

          <section className="cat-cta">
            <div>
              <h2>{pageSport && cityCatalog && findVoice ? `Вы ${findVoice.you}${catalogFindRest(findVoice)} в ${cityCatalog.locative}?` : cityCatalog ? `Вы тренер в ${cityCatalog.locative}?` : findVoice ? `Вы ${findVoice.you}${catalogFindRest(findVoice)}?` : `Вы тренер ${voice.po ? `по ${keyword}` : keyword}?`}</h2>
              <p>{TRAINER_INVITE_LINE}</p>
            </div>
            <Link to="/join/trainer">Стать тренером</Link>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
