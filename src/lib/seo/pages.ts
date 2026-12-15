import { listPublishedSportCategories } from "@/lib/catalog/sport-taxonomy";
import { seoHead } from "@/lib/seo/head";
import {
  aboutPage,
  blogPosting,
  breadcrumbList,
  collectionPage,
  contactPage,
  faqPage,
  homeGraph,
  webPage,
  type SeoCrumb,
} from "@/lib/seo/schema";
import { CLUB_PRICING_FAQ } from "@/lib/clubs/pricing";
import { absoluteUrl, SITE_EMAIL, siteTitle } from "@/lib/seo/site";

/**
 * `@type` values each live template emits. An empty list is noindex and has no JSON-LD.
 * Offer is not listed: it appears only for an `N BYN` price. AggregateRating is never emitted.
 * FAQPage is omitted when that page has no visible questions.
 * A route calls the helper for its kind. It does not build a schema.org object.
 */
export const SEO_PAGE_TYPES = {
  home: ["Organization", "WebSite", "SearchAction", "FAQPage"],
  categories: ["BreadcrumbList", "CollectionPage", "ItemList"],
  category: ["BreadcrumbList", "CollectionPage", "FAQPage"],
  sport: ["BreadcrumbList", "CollectionPage", "FAQPage"],
  city: ["BreadcrumbList", "CollectionPage"],
  citySport: ["BreadcrumbList", "CollectionPage"],
  trainer: ["BreadcrumbList", "ProfilePage", "Person"],
  map: ["BreadcrumbList", "WebPage"],
  about: ["AboutPage"],
  contacts: ["BreadcrumbList", "ContactPage", "Organization"],
  offer: ["BreadcrumbList", "WebPage"],
  privacy: ["BreadcrumbList", "WebPage"],
  join: ["BreadcrumbList", "WebPage"],
  pricing: ["BreadcrumbList", "WebPage", "FAQPage"],
  club: ["BreadcrumbList", "SportsActivityLocation", "PostalAddress"],
  blog: ["BreadcrumbList", "CollectionPage", "ItemList"],
  author: ["BreadcrumbList", "CollectionPage", "ItemList"],
  article: ["BreadcrumbList", "BlogPosting"],
  clubs: [],
  search: [],
  auth: [],
  cabinet: [],
} as const;

export type SeoPageKind = keyof typeof SEO_PAGE_TYPES;

const HOME_TITLE = siteTitle("Найти тренера в Беларуси");
const HOME_DESCRIPTION =
  "Тренеры в Беларуси по виду спорта и городу. Цена, формат и контакты: индивидуально или в группе, для себя или для ребёнка.";

export const CATEGORIES_CRUMB = "Категории спорта";
const CATEGORIES_TITLE = siteTitle("Категории спорта — тренеры в Беларуси");
const CATEGORIES_DESCRIPTION =
  "Категории спорта в каталоге тренеров Беларуси: единоборства, фитнес, йога, плавание, командные игры и другие направления.";

export const MAP_CRUMB = "Карта";
const MAP_TITLE = siteTitle("Тренеры на карте Беларуси");
export const MAP_DESCRIPTION =
  "Тренеры на карте Беларуси. Вид спорта и город — фильтры, цена занятия — на карточке.";

export const CLUBS_CRUMB = "Клубы";
const CLUBS_TITLE = siteTitle("Спортивные клубы и залы Беларуси");
const CLUBS_DESCRIPTION =
  "Каталог клубов, студий и залов Беларуси. Карточки появятся здесь после публикации.";

const INFO_PAGES = {
  about: {
    path: "/about",
    crumb: "О сервисе",
    title: siteTitle("О сервисе"),
    description:
      "Trenio — каталог спортивных тренеров и клубов Беларуси. Карточку публикует сам тренер, клиент пишет напрямую, процент с занятий не берём.",
  },
  contacts: {
    path: "/contacts",
    crumb: "Контакты",
    title: siteTitle("Контакты"),
    description: `Написать trenio.by: ${SITE_EMAIL}. Вопросы по карточке, оферте и персональным данным.`,
  },
  offer: {
    path: "/offer",
    crumb: "Договор оферты",
    title: siteTitle("Договор оферты"),
    description: "Публичная оферта на бесплатное размещение профиля тренера в каталоге trenio.by.",
  },
  privacy: {
    path: "/privacy",
    crumb: "Политика конфиденциальности",
    title: siteTitle("Политика конфиденциальности"),
    description:
      "Какие данные обрабатывает trenio.by: аккаунт, карточка тренера, сообщения, отзывы и cookie города.",
  },
  joinClub: {
    path: "/join/club",
    crumb: "Клубам",
    title: siteTitle("Добавить клуб"),
    description:
      "Заявка клуба в каталог trenio.by: название, Instagram, Telegram и телефон. Профили тренеров остаются отдельными, размещение бесплатное.",
  },
  pricing: {
    path: "/pricing",
    crumb: "Тарифы для клубов",
    title: siteTitle("Тарифы для клубов"),
    description:
      "Базовая страница клуба на trenio.by бесплатно. Тариф «Продвижение» — 39 руб. в месяц, за год 31,20 руб. в месяц.",
  },
  join: {
    path: "/join/trainer",
    crumb: "Тренерам",
    title: siteTitle("Стать тренером — бесплатная карточка"),
    description:
      "Скинь свой Instagram — профиль заполним мы. Бесплатная карточка в каталоге Беларуси. Не опубликуем, пока ты её не увидишь.",
  },
} as const;

export type InfoPageKind = keyof typeof INFO_PAGES;

export function infoPageCopy(kind: InfoPageKind) {
  return INFO_PAGES[kind];
}

export function homePageHead(faq: Array<{ q: string; a: string }>) {
  return seoHead({
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    path: "/",
    jsonLd: homeGraph(faq),
  });
}

export function categoriesIndexHead() {
  return seoHead({
    title: CATEGORIES_TITLE,
    description: CATEGORIES_DESCRIPTION,
    path: "/categories",
    jsonLd: [
      breadcrumbList([
        { name: "Главная", path: "/" },
        { name: CATEGORIES_CRUMB, path: "/categories" },
      ]),
      collectionPage({
        name: CATEGORIES_CRUMB,
        path: "/categories",
        description: CATEGORIES_DESCRIPTION,
        items: listPublishedSportCategories().map((category) => ({
          name: category.label,
          path: `/categories/${category.slug}`,
        })),
      }),
    ],
  });
}

/** `filtered` is a `?sports=` or `?city=` map. That URL stays noindex and emits no graph. */
export function mapPageHead(filtered = false) {
  return seoHead({
    title: MAP_TITLE,
    description: MAP_DESCRIPTION,
    path: "/map",
    index: !filtered,
    jsonLd: [
      breadcrumbList([
        { name: "Главная", path: "/" },
        { name: MAP_CRUMB, path: "/map" },
      ]),
      webPage({ name: "Тренеры на карте", path: "/map", description: MAP_DESCRIPTION }),
    ],
  });
}

export function infoPageHead(kind: InfoPageKind) {
  const page = INFO_PAGES[kind];
  const node =
    kind === "about"
      ? aboutPage({ name: page.crumb, path: page.path, description: page.description })
      : kind === "contacts"
        ? contactPage({ name: page.crumb, path: page.path, description: page.description })
        : webPage({ name: page.crumb, path: page.path, description: page.description });
  return seoHead({
    title: page.title,
    description: page.description,
    path: page.path,
    jsonLd: [
      ...(kind === "about"
        ? []
        : [
            breadcrumbList([
              { name: "Главная", path: "/" },
              { name: page.crumb, path: page.path },
            ]),
          ]),
      node,
      ...(kind === "pricing" ? [faqPage([...CLUB_PRICING_FAQ])] : []),
    ],
  });
}

export type ClubSeoSource = {
  slug: string;
  name: string;
  city: { slug: string; label: string };
  address: string;
  index?: boolean;
};

/** Visible club crumbs. The city step matches the nav under the header. */
export function clubBreadcrumbs(club: ClubSeoSource): SeoCrumb[] {
  const place = club.city.label === "Минск" ? "Минске" : club.city.label;
  return [
    { name: "Главная", path: "/" },
    { name: `Клубы в ${place}`, path: `/clubs/${club.city.slug}` },
    { name: club.name, path: `/clubs/${club.slug}` },
  ];
}

export function clubPageHead(club: ClubSeoSource | null | undefined) {
  if (!club) {
    return {
      meta: [{ title: siteTitle("Клуб") }, { name: "robots", content: "noindex, follow" }],
      links: [],
      scripts: [],
    };
  }
  const path = `/clubs/${club.slug}`;
  return seoHead({
    title: siteTitle(`${club.name} — клуб в ${club.city.label}`),
    description: `${club.name}: направления, тренеры и контакты. ${club.address}.`,
    path,
    type: "profile",
    index: club.index !== false,
    jsonLd: [
      breadcrumbList(clubBreadcrumbs(club)),
      {
        "@context": "https://schema.org",
        "@type": "SportsActivityLocation",
        name: club.name,
        url: absoluteUrl(path),
        address: {
          "@type": "PostalAddress",
          streetAddress: club.address,
          addressLocality: club.city.label,
          addressCountry: "BY",
        },
      },
    ],
  });
}

/** Empty shell stays noindex. A published club list becomes a collection of those cards. */
export function clubsIndexHead(clubs: Array<{ slug: string; name: string }>) {
  if (clubs.length === 0) {
    return seoHead({
      title: CLUBS_TITLE,
      description: CLUBS_DESCRIPTION,
      path: "/clubs",
      index: false,
    });
  }
  return seoHead({
    title: CLUBS_TITLE,
    description: CLUBS_DESCRIPTION,
    path: "/clubs",
    jsonLd: [
      breadcrumbList([
        { name: "Главная", path: "/" },
        { name: CLUBS_CRUMB, path: "/clubs" },
      ]),
      collectionPage({
        name: "Спортивные клубы и залы Беларуси",
        path: "/clubs",
        description: CLUBS_DESCRIPTION,
        items: clubs.map((club) => ({ name: club.name, path: `/clubs/${club.slug}` })),
      }),
    ],
  });
}

const BLOG_TITLE = siteTitle("Блог тренеров");
export const BLOG_DESCRIPTION =
  "От тренеров — для тренеров и пользователей. Пишите, учитесь, развивайтесь!";

export function blogIndexHead(
  posts: Array<{ title: string; path: string | null }>,
  filtered = false,
) {
  const items = posts.flatMap((post) => (post.path ? [{ name: post.title, path: post.path }] : []));
  if (items.length === 0 || filtered) {
    return seoHead({
      title: BLOG_TITLE,
      description: BLOG_DESCRIPTION,
      path: "/blog",
      index: false,
    });
  }
  return seoHead({
    title: BLOG_TITLE,
    description: BLOG_DESCRIPTION,
    path: "/blog",
    jsonLd: [
      breadcrumbList([
        { name: "Главная", path: "/" },
        { name: "Блог", path: "/blog" },
      ]),
      collectionPage({
        name: "Блог тренеров",
        path: "/blog",
        description: BLOG_DESCRIPTION,
        items,
      }),
    ],
  });
}

export function blogCategoryHead(category: {
  slug: string;
  label: string;
  posts: Array<{ title: string; path: string | null }>;
}) {
  const path = `/blog/${category.slug}`;
  const description = `Статьи тренеров: ${category.label}. Тренировки, техника и опыт.`;
  const items = category.posts.flatMap((post) =>
    post.path ? [{ name: post.title, path: post.path }] : [],
  );
  if (items.length === 0) {
    return seoHead({
      title: siteTitle(`Блог: ${category.label}`),
      description,
      path,
      index: false,
    });
  }
  return seoHead({
    title: siteTitle(`Блог: ${category.label}`),
    description,
    path,
    jsonLd: [
      breadcrumbList([
        { name: "Главная", path: "/" },
        { name: "Блог", path: "/blog" },
        { name: category.label, path },
      ]),
      collectionPage({ name: `Блог: ${category.label}`, path, description, items }),
    ],
  });
}

export function blogArticleHead(
  article: {
    title: string;
    description: string;
    path: string;
    categorySlug: string;
    categoryLabel: string;
    publishedAt: string | null;
    authorNick: string;
    authorPath?: string;
    trainerSlug: string;
    coverPath: string;
    index: boolean;
  } | null,
) {
  if (!article) {
    return seoHead({
      title: siteTitle("Статья"),
      description: "Статья тренера.",
      path: "/blog",
      index: false,
    });
  }
  if (!article.index || !article.publishedAt) {
    return seoHead({
      title: siteTitle(article.title),
      description: article.description,
      path: article.path,
      index: false,
    });
  }
  return seoHead({
    title: siteTitle(article.title),
    description: article.description,
    path: article.path,
    type: "article",
    image: article.coverPath || null,
    imageAlt: article.coverPath ? article.title : undefined,
    jsonLd: [
    breadcrumbList([
      { name: "Главная", path: "/" },
      { name: "Блог", path: "/blog" },
      ...(article.categorySlug && article.categoryLabel
        ? [{ name: article.categoryLabel, path: `/blog/${article.categorySlug}` }]
        : []),
      { name: article.title, path: article.path },
    ]),
      blogPosting({
        title: article.title,
        description: article.description,
        path: article.path,
        publishedAt: article.publishedAt,
        authorName: article.authorNick,
        authorPath: article.authorPath || undefined,
        image: article.coverPath || undefined,
      }),
    ],
  });
}

export function blogAuthorsHead(authors: Array<{ nick: string; label: string }>) {
  const items = authors.map((author) => ({
    name: author.label,
    path: `/blog/author/${author.nick}`,
  }));
  if (items.length === 0) {
    return seoHead({
      title: siteTitle("Авторы блога"),
      description: "Тренеры, которые ведут блог на Trenio.",
      path: "/blog/author",
      index: false,
    });
  }
  return seoHead({
    title: siteTitle("Авторы блога"),
    description: "Тренеры, которые ведут блог на Trenio.",
    path: "/blog/author",
    jsonLd: [
      breadcrumbList([
        { name: "Главная", path: "/" },
        { name: "Блог", path: "/blog" },
        { name: "Авторы", path: "/blog/author" },
      ]),
      collectionPage({
        name: "Авторы блога",
        path: "/blog/author",
        description: "Тренеры, которые ведут блог на Trenio.",
        items,
      }),
    ],
  });
}

export function blogAuthorHead(
  author: {
    nick: string;
    label: string;
    tiles: Array<{ title: string; path: string | null }>;
  } | null,
  filtered = false,
) {
  if (!author) {
    return seoHead({
      title: siteTitle("Автор"),
      description: "Статьи тренера.",
      path: "/blog/author",
      index: false,
    });
  }
  const path = `/blog/author/${author.nick}`;
  const items = author.tiles.flatMap((tile) =>
    tile.path ? [{ name: tile.title, path: tile.path }] : [],
  );
  if (items.length === 0 || filtered) {
    return seoHead({
      title: siteTitle(author.label),
      description: `Статьи тренера ${author.label}.`,
      path,
      index: false,
    });
  }
  return seoHead({
    title: siteTitle(`Блог: ${author.label}`),
    description: `Статьи тренера ${author.label}.`,
    path,
    jsonLd: [
      breadcrumbList([
        { name: "Главная", path: "/" },
        { name: "Блог", path: "/blog" },
        { name: "Авторы", path: "/blog/author" },
        { name: author.label, path },
      ]),
      collectionPage({
        name: author.label,
        path,
        description: `Статьи тренера ${author.label}.`,
        items,
      }),
    ],
  });
}

export function searchPageHead(query: string) {
  const q = query.trim() || "Поиск тренера";
  return seoHead({
    title: siteTitle(q),
    description: `Результаты поиска тренеров: ${q}. Карта и карточки рядом.`,
    path: "/search",
    index: false,
  });
}
