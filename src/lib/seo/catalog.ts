import type { CatalogSport } from "@/lib/catalog/catalog-sports";
import { catalogFindRest, catalogFindVoice, catalogPagePhrase, catalogSportPath } from "@/lib/catalog/catalog-sports";
import type { CityCatalogPage } from "@/lib/catalog/city-pages";
import { pickSearchAlias } from "@/lib/catalog/sport-taxonomy";
import { seoHead } from "@/lib/seo/head";
import { breadcrumbList, collectionPage, faqPage, type SeoCrumb } from "@/lib/seo/schema";
import { documentLead, siteTitle } from "@/lib/seo/site";
import { clipMeta } from "@/lib/seo/text";

function sentenceAlias(alias: string | undefined) {
  if (!alias) return "";
  return ` ${alias.charAt(0).toUpperCase()}${alias.slice(1)}.`;
}

/** The share image is the homepage card. `parentSlug` names the section for a later file. */
export function categoryRouteHead(input: {
  title: string;
  description: string;
  path: string;
  crumbs: SeoCrumb[];
  faq: Array<{ q: string; a: string }>;
  parentSlug?: string;
}) {
  const name = documentLead(input.title);
  return seoHead({
    title: input.title,
    description: input.description,
    path: input.path,
    jsonLd: [
      breadcrumbList(input.crumbs),
      collectionPage({ name, path: input.path, description: input.description }),
      faqPage(input.faq),
    ],
  });
}

export function cityCatalogDescription(city: CityCatalogPage, sport: CatalogSport | null) {
  if (!sport) {
    return `Тренеры в ${city.locative} по всем видам спорта. Подбор по направлению, цене и формату.`;
  }
  const voice = catalogFindVoice(sport);
  const person = `${voice.you.charAt(0).toLocaleUpperCase("ru")}${voice.you.slice(1)}`;
  const extra = sentenceAlias(pickSearchAlias(voice.keyword || voice.you, sport.aliases));
  return clipMeta(
    `${person}${catalogFindRest(voice)} в ${city.locative}.${extra} Цена, формат и опыт — индивидуально или в группе, для взрослых и детей.`,
  );
}

export function catalogPageHead(
  city: CityCatalogPage,
  sport: CatalogSport | null,
  noindex = false,
) {
  const phrase = catalogPagePhrase(city, sport);
  const path = sport ? catalogSportPath(city.slug, sport) : `/city/${city.slug}`;
  const crumbs: SeoCrumb[] = [
    { name: "Главная", path: "/" },
    { name: city.name, path: `/city/${city.slug}` },
  ];
  if (sport) crumbs.push({ name: sport.label, path });
  const description = cityCatalogDescription(city, sport);
  return seoHead({
    title: siteTitle(phrase),
    description,
    path,
    index: !noindex,
    jsonLd: noindex
      ? []
      : [breadcrumbList(crumbs), collectionPage({ name: phrase, path, description })],
  });
}
