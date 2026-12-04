---
name: trenio-seo
description: Adapts Trenio.by pages for Google and Yandex in Belarus — titles, descriptions, canonical URLs, robots, sitemap, and schema.org. Use when editing a public route, head meta, catalog copy, sitemap, robots.txt, or when the user mentions SEO, индексацию, мета-теги, schema.org, микроразметку, or ключевые слова.
---

# Trenio SEO

Search for this catalog is Russian, local, and split between Google and Yandex. The page is written for one query. Filters stay filters.

## Read

| Task | File |
| --- | --- |
| Which URL is indexable, and what its title is | [pages.md](pages.md) |
| Why that query, and what not to add | [demand.md](demand.md) |
| Head tags and JSON-LD | [markup.md](markup.md) |
| Analytics, Search Console, Webmaster, Metrika | [cabinets.md](cabinets.md) |

Product copy and the URL rules stay in `docs/PRODUCT.md` §6 and `.cursor/rules/url-slugs.mdc`. Do not invent a second URL map.

## Adapt a page

1. Classify it with [pages.md](pages.md). Private, token, empty-shell, and filtered URLs are `noindex`. A city + one sport page is `noindex` and stays out of the sitemap until a published trainer matches that city and sport. The page itself stays open. Publishing the trainer puts the URL back into the index and the sitemap with no extra switch.
2. Build the document with the page-kind helper. It calls `seoHead` from `src/lib/seo/head.ts`. Canonical is absolute and has no query string.
3. H1 stays the product sentence already on the page (`Найти тренера по …`, `Я ищу тренера`, `Привет!`). The title carries the same query, then ` | ` and `SITE_NAME` (`Я ищу тренера на trenio.by`) via `siteTitle`. Do not rewrite the H1 to stuff a keyword. A trainer title leads with the person's name, then the full stored headline, then the city (`Виктория Шкредова — инструктор ЛФК и тренер по осанке в Минске`). The first letter of the headline is lowercase unless that word is an abbreviation. The headline stays the whole profile line, not one sport cut out of it.
4. Description is one or two sentences: the query, then city, price, and format. One extra alias from `pickSearchAlias`. Never a comma list of aliases.
5. Call the helper for that page kind (`homePageHead`, `categoryRouteHead`, `catalogPageHead`, `trainerSeoHead`, `mapPageHead`, `infoPageHead`, `clubPageHead`, `clubsIndexHead`, `searchPageHead`). The helper attaches the graph. Do not write a JSON-LD object in the route. Breadcrumbs match the crumbs on the page. FAQ matches the questions on the page. No `AggregateRating`: Google rejects it on `Person`. No telephone in the graph. A `noindex` page emits no graph.
6. New indexable URLs go into `listCatalogSitemapPaths` or the static list in `src/routes/sitemap[.]xml.ts`. A published trainer profile is added by `listPublishedTrainerSitemapEntries`, not by that static list. `noindex` URLs stay out of the sitemap.
7. Run `npm test` so `src/lib/seo/head.test.ts` still passes.

```ts
// wrong: a filter becomes a URL, the description is a keyword list, and the route writes JSON-LD
title: "Бокс для детей недорого Минск | тренер бокс бокс Минск"

// right: the city page that already exists. The helper attaches BreadcrumbList and CollectionPage.
catalogPageHead(brest, boxing)
```

## Recommend

Recommend only when the change would move indexing, the query match, crawl, or trust. One item, this shape:

```
Page:
Evidence:
Change:
Leave:
```

`Leave` is the tempting extra that should not be done. No volumes, no tool list, no "consider adding more content".

## Do not

- `https://dev.trenio.by`. That host is the closed dev project. It stays `noindex`, has no sitemap, and is not submitted to Search Console or Webmaster. Canonical, Open Graph, and the sitemap stay on `https://trenio.by`.
- A Belarusian (`be`) mirror. Commercial sports queries in Belarus are Russian. `html lang` is `ru`.
- A URL for audience, format, goal, price, or "онлайн". Those are filters and `noindex`.
- District or metro URLs until Wordstat (Belarus) shows that query as its own intent, separate from the city page.
- Claims that a trainer is checked, certified, or safe. Confirmation of a phone, Telegram, or email is confirmation of the channel.
- Keyword density, link schemes, or a second sitemap for filters.
- Changing `--layout-max`, icon stroke, or the PWA manifest `lang` (it is already `ru`).

## Open

These are the live gaps. Repeat one only when the task touches it.

- The default share image is `/og.png`: the brand share card, 1200×630. Every trainer page with a photo uses `/og/trainers/{slug}.jpg` for Open Graph, the Person image, and the sitemap. The file is that page's current first gallery photo (the same frame the page shows), rendered as a 1200×630 baseline JPEG. The query carries the profile time and that file name, so a new lead photo is a new URL. A category, sport, or city-and-sport page uses `/og/categories/{parent}.jpg`: the section illustration fitted whole into the same frame. Messenger titles omit the site name (`og:title` and `twitter:title` are `documentLead`). Do not emit `og:site_name`: clients put that tag on the first line of the card. The document title still ends with the site name.
- `/blog` stays out of the sitemap until a post is published. A published article uses `blogArticleHead`. The author's page uses `blogAuthorHead` and enters the sitemap with that article. An empty index is noindex.
- `/clubs` is `noindex` while `CLUBS_LIST` is empty. Index it when a published club exists, and use the `SportsActivityLocation` graph already on `/clubs/$slug`.
- City and category pages do not emit `ItemList` of trainers. Add it only from the trainers the page actually renders.
- Search cabinets and the two counters are in [cabinets.md](cabinets.md). Do not add a second GA tag, a second Metrika counter, Tag Manager, a Yandex Business card, or a site move. Do not commit verification tokens.
- `PUBLISHED_TRAINERS` stays empty until a real profile is published.
- `/search` is disallowed and `noindex`. The `SearchAction` still points at `?sport=`. Do not open `/search` to crawlers to chase a sitelinks box.
- The SSR crash page in `src/lib/error-page.ts` is the Russian maintenance screen, the same document as `public/maintenance.html`. It is `noindex`. Do not add links or a second public URL for it.
