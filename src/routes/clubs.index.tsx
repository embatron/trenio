import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";

import { CatalogEmpty } from "@/components/catalog-empty";
import { CatalogSearchForm } from "@/components/catalog-search-form";
import { ClubCatalogCard } from "@/components/club-catalog-card";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { catalogSportByName } from "@/lib/catalog/catalog-sports";
import { matchesCatalogAudience } from "@/lib/catalog/published-trainers";
import { listPublicClubsFn } from "@/lib/clubs/functions";
import { pluralRu } from "@/lib/ru-plural";
import { CLUBS_CRUMB, clubsIndexHead } from "@/lib/seo/pages";

export const Route = createFileRoute("/clubs/")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    sport?: string;
    location?: string;
    audience?: "adult" | "child";
    format?: "individual" | "group" | "all";
  } => ({
    sport: typeof search.sport === "string" ? search.sport : "",
    location: typeof search.location === "string" ? search.location : "",
    audience: search.audience === "child" ? ("child" as const) : ("adult" as const),
    format: search.format === "individual" || search.format === "group" ? search.format : "all",
  }),
  loader: async () => ({ clubs: await listPublicClubsFn() }),
  head: ({ loaderData }) => clubsIndexHead(loaderData?.clubs ?? []),
  component: ClubsListPage,
});

const CSS = `
.clubs-page { background: var(--white); }
.clubs-hero { padding-top: 12px; }
.clubs-hero .layout-container { display: grid; gap: 8px; }
.clubs-hero h1 { margin: 0; font-size: var(--fs-page); line-height: 1.15; letter-spacing: var(--tracking-heading); font-weight: var(--fw-heading); color: var(--dark); }
.clubs-hero p { margin: 0; font-size: var(--fs-meta); line-height: 1.45; color: var(--muted); max-width: 68ch; }
.clubs-hero__search { width: 100%; margin-top: 8px; }
.clubs-results { padding-top: 16px; padding-bottom: 28px; }
.clubs-results .layout-container { display: grid; gap: 16px; }
.clubs-count { margin: 0; font-size: 15px; color: var(--muted); font-weight: var(--fw-ui); }
.clubs-count b { color: var(--dark); font-weight: var(--fw-title); }
.clubs-count a { color: inherit; font-weight: var(--fw-body); text-decoration-line: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; margin-left: 12px; }
.clubs-count a:hover { color: var(--primary); }
`;

function ClubsListPage() {
  const { clubs } = Route.useLoaderData();
  const search = Route.useSearch();
  const sportQuery = (search.sport ?? "").trim();
  const sport = sportQuery ? catalogSportByName(sportQuery) : undefined;
  const location = (search.location ?? "").trim();
  const audience = search.audience === "child" ? "child" : "adult";
  const format = search.format === "individual" || search.format === "group" ? search.format : "all";
  const visible = useMemo(() => {
    const sportSlug = sport?.slug ?? sportQuery;
    return clubs
      .filter((club) => {
        if (location && club.city !== location) return false;
        if (sportQuery) {
          const matches = club.sports.some(
            (item) =>
              item.slug === sportSlug || item.parentSlug === sportSlug || item.label === sportQuery,
          );
          if (!matches) return false;
        }
        if (!matchesCatalogAudience(club.audiences, audience)) return false;
        if (format !== "all" && !club.formats.includes(format)) return false;
        return true;
      })
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, "ru"));
  }, [audience, clubs, format, location, sport?.slug, sportQuery]);

  return (
    <div className="page-shell clubs-page">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <SiteHeader />
      <main>
        <section className="clubs-hero">
          <div className="layout-container">
            <nav aria-label="Хлебные крошки">
              <ol className="breadcrumbs">
                <li>
                  <Link to="/">Главная</Link>
                </li>
                <li className="is-current" aria-current="page">
                  {CLUBS_CRUMB}
                </li>
              </ol>
            </nav>
            <h1>Спортивные клубы и залы</h1>
            <p>Клубы, студии и залы с адресом, ценой и контактом для записи.</p>
            <div className="clubs-hero__search">
              <CatalogSearchForm
                variant="hero"
                mode="club"
                showModeTabs={false}
                sport={sportQuery}
                location={location || undefined}
                audience={audience}
                format={format === "all" ? "group" : format}
              />
            </div>
          </div>
        </section>
        <section className="clubs-results">
          <div className="layout-container">
            <p className="clubs-count">
              Найдено <b>{visible.length}</b> {pluralRu(visible.length, "клуб", "клуба", "клубов")}
              <Link to="/join/club">Добавить клуб</Link>
            </p>
            {visible.length > 0 ? (
              <div className="clubs-grid">
                {visible.map((club) => (
                  <ClubCatalogCard key={club.slug} club={club} countImpression />
                ))}
              </div>
            ) : (
              <CatalogEmpty
                title="Клубов с такими условиями пока нет"
                note="Добавьте страницу клуба: направления, адрес, цена и контакт для записи."
                action={{ to: "/join/club", label: "Добавить клуб" }}
              />
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
