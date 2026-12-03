import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { CatalogModeTabs } from "@/components/catalog-mode-tabs";
import { ClubCatalogCard } from "@/components/club-catalog-card";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { BELARUS_CITIES } from "@/lib/catalog/city-taxonomy";
import { matchesCatalogAudience } from "@/lib/catalog/published-trainers";
import { listSecondLevelSports } from "@/lib/catalog/sport-taxonomy";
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
.clubs-page { min-height: 100vh; background: var(--bg); }
.clubs-hero, .clubs-grid-wrap, .clubs-cta { max-width: var(--layout-max); margin: 0 auto; padding-inline: var(--layout-gutter); }
.clubs-hero { padding-block: var(--layout-section-y) 28px; }
.clubs-hero__crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 14px; color: var(--muted); font-size: 13px; }
.clubs-hero__crumbs a { color: var(--muted); text-decoration: none; }
.clubs-hero h1 { max-width: 880px; margin: 0 0 14px; font-size: var(--fs-page); line-height: 1.15; letter-spacing: var(--tracking-heading); color: var(--dark); }
.clubs-hero p { max-width: 720px; margin: 0 0 22px; color: var(--text); font-size: 17px; line-height: 1.55; }
.clubs-hero__stats { display: flex; flex-wrap: wrap; gap: 18px 34px; padding: 20px 22px; border: 1px solid rgba(var(--dark-rgb), 0.05); border-radius: var(--card-radius); background: var(--white); }
.clubs-hero__stat strong { display: block; color: var(--dark); font-size: 26px; font-weight: var(--fw-heading); }
.clubs-hero__stat span { color: var(--muted); font-size: 13px; }
.clubs-toolbar { border-block: 1px solid rgba(var(--dark-rgb), 0.06); background: rgba(var(--bg-rgb), 0.92); }
.clubs-toolbar__inner { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; max-width: var(--layout-max); margin: 0 auto; padding: 14px var(--layout-gutter); }
.chip-select { position: relative; display: inline-flex; align-items: center; min-height: 44px; padding: 0 12px; border: 1px solid rgba(var(--dark-rgb), 0.12); border-radius: 999px; background: var(--white); color: var(--dark); font-size: 13px; font-weight: var(--fw-title); }
.chip-select select { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
.chip-select span { max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.toolbar-spacer { flex: 1; }
.toolbar-count { color: var(--muted); font-size: 14px; }
.clubs-grid-wrap { padding-block: 28px var(--layout-section-y); }
.clubs-empty { display: grid; gap: 12px; justify-items: start; padding: 28px; border: 1px solid rgba(var(--dark-rgb), 0.06); border-radius: var(--card-radius); background: var(--white); }
.clubs-empty h2 { margin: 0; color: var(--dark); font-size: 22px; }
.clubs-empty p { margin: 0; color: var(--muted); line-height: 1.55; }
.clubs-empty__actions { display: flex; flex-wrap: wrap; gap: 10px; }
.clubs-empty__actions a, .clubs-cta a { display: inline-flex; align-items: center; min-height: 44px; padding: 10px 18px; border-radius: 999px; background: var(--primary); color: var(--white); text-decoration: none; font-weight: var(--fw-title); }
.clubs-empty__actions a:first-child { background: var(--dark); }
.clubs-cta { padding-bottom: var(--layout-section-y); }
.clubs-cta__inner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 20px; padding: 28px; border-radius: var(--card-radius); background: var(--dark); color: var(--white); }
.clubs-cta h2 { margin: 0 0 6px; font-size: 24px; }
.clubs-cta p { max-width: 580px; margin: 0; color: rgba(255,255,255,0.72); line-height: 1.5; }
@media (max-width: 640px) { .clubs-hero p { font-size: 15px; } .clubs-hero__stats { padding: 16px; } .chip-select span { max-width: 130px; } .clubs-cta__inner { padding: 22px 18px; } }
`;

function ClubsListPage() {
  const { clubs } = Route.useLoaderData();
  const initial = Route.useSearch();
  const [city, setCity] = useState(initial.location || "Все города");
  const [direction, setDirection] = useState(initial.sport || "Все направления");
  const [audience, setAudience] = useState<"all" | "adult" | "child">(
    initial.audience === "child" ? "child" : "all",
  );
  const [format, setFormat] = useState(initial.format || "all");
  const [sort, setSort] = useState("name");
  const directions = useMemo(() => listSecondLevelSports(), []);

  const list = useMemo(() => {
    const filtered = clubs.filter((club) => {
      if (city !== "Все города" && club.city !== city) return false;
      if (
        direction !== "Все направления" &&
        !club.sports.some((sport) => sport.slug === direction || sport.parentSlug === direction)
      )
        return false;
      if (audience !== "all" && !matchesCatalogAudience(club.audiences, audience)) return false;
      if (format !== "all" && club.formats.length > 0 && !club.formats.includes(format))
        return false;
      return true;
    });
    return filtered.sort((a, b) =>
      sort === "price"
        ? (a.priceFrom ?? Number.MAX_SAFE_INTEGER) - (b.priceFrom ?? Number.MAX_SAFE_INTEGER) ||
          a.name.localeCompare(b.name, "ru")
        : a.name.localeCompare(b.name, "ru"),
    );
  }, [audience, city, clubs, direction, format, sort]);

  return (
    <div className="clubs-page">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <SiteHeader />
      <section className="clubs-hero">
        <div className="clubs-hero__crumbs">
          <Link to="/">Главная</Link>
          <span aria-hidden="true">/</span>
          <span className="is-current" aria-current="page">
            {CLUBS_CRUMB}
          </span>
        </div>
        <CatalogModeTabs
          mode="club"
          sport={
            direction === "Все направления"
              ? ""
              : (directions.find((sport) => sport.slug === direction)?.label ?? direction)
          }
          location={city === "Все города" ? "" : city}
          audience={audience === "child" ? "child" : "adult"}
          format={format === "all" ? "individual" : format}
        />
        <h1>Спортивные клубы и секции Беларуси</h1>
        <p>
          Выбирайте место по направлению, городу и формату: адрес, цены и способ записи — на
          странице клуба.
        </p>
        <div className="clubs-hero__stats">
          <div className="clubs-hero__stat">
            <strong>{clubs.length}</strong>
            <span>{pluralRu(clubs.length, "клуб", "клуба", "клубов")}</span>
          </div>
          <div className="clubs-hero__stat">
            <strong>{new Set(clubs.map((club) => club.city)).size}</strong>
            <span>
              {pluralRu(new Set(clubs.map((club) => club.city)).size, "город", "города", "городов")}
            </span>
          </div>
          <div className="clubs-hero__stat">
            <strong>
              {new Set(clubs.flatMap((club) => club.sports.map((sport) => sport.slug))).size}
            </strong>
            <span>
              {pluralRu(
                new Set(clubs.flatMap((club) => club.sports.map((sport) => sport.slug))).size,
                "направление",
                "направления",
                "направлений",
              )}
            </span>
          </div>
        </div>
      </section>

      <div className="clubs-toolbar">
        <div className="clubs-toolbar__inner">
          <label className="chip-select">
            <span>{city}</span>
            <select
              value={city}
              onChange={(event) => setCity(event.target.value)}
              aria-label="Город"
            >
              <option>Все города</option>
              {BELARUS_CITIES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="chip-select">
            <span>
              {direction === "Все направления"
                ? direction
                : (directions.find((sport) => sport.slug === direction)?.label ?? direction)}
            </span>
            <select
              value={direction}
              onChange={(event) => setDirection(event.target.value)}
              aria-label="Направление"
            >
              <option value="Все направления">Все направления</option>
              {directions.map((sport) => (
                <option key={sport.slug} value={sport.slug}>
                  {sport.label}
                </option>
              ))}
            </select>
          </label>
          <label className="chip-select">
            <span>
              {audience === "all" ? "Для всех" : audience === "child" ? "Для ребёнка" : "Для себя"}
            </span>
            <select
              value={audience}
              onChange={(event) => setAudience(event.target.value as typeof audience)}
              aria-label="Аудитория"
            >
              <option value="all">Для всех</option>
              <option value="adult">Для себя</option>
              <option value="child">Для ребёнка</option>
            </select>
          </label>
          <label className="chip-select">
            <span>
              {format === "all"
                ? "Любой формат"
                : format === "group"
                  ? "В группе"
                  : "Индивидуально"}
            </span>
            <select
              value={format}
              onChange={(event) => setFormat(event.target.value as "individual" | "group" | "all")}
              aria-label="Формат"
            >
              <option value="all">Любой формат</option>
              <option value="individual">Индивидуально</option>
              <option value="group">В группе</option>
            </select>
          </label>
          <label className="chip-select">
            <span>{sort === "price" ? "Сначала дешевле" : "По названию"}</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              aria-label="Сортировка"
            >
              <option value="name">По названию</option>
              <option value="price">Сначала дешевле</option>
            </select>
          </label>
          <div className="toolbar-spacer" />
          <div className="toolbar-count">
            Найдено: <strong>{list.length}</strong>
          </div>
        </div>
      </div>

      <section className="clubs-grid-wrap">
        {list.length > 0 ? (
          <div className="clubs-grid">
            {list.map((club) => (
              <ClubCatalogCard key={club.id} club={club} />
            ))}
          </div>
        ) : (
          <div className="clubs-empty">
            <h2>
              {clubs.length === 0
                ? "Здесь появятся клубы и секции"
                : "По этим фильтрам никого не нашлось"}
            </h2>
            <p>
              {clubs.length === 0
                ? "Добавьте свой клуб или посмотрите тренеров по тому же направлению."
                : "Сбросьте часть фильтров или переключитесь на поиск тренера."}
            </p>
            <div className="clubs-empty__actions">
              <Link
                to="/search"
                search={{
                  sport: initial.sport ?? "",
                  location: initial.location ?? "",
                  audience: initial.audience ?? "adult",
                  format: initial.format === "group" ? "group" : "individual",
                }}
              >
                Найти тренера
              </Link>
              <Link to="/join/club">Добавить клуб</Link>
            </div>
          </div>
        )}
      </section>

      <section className="clubs-cta">
        <div className="clubs-cta__inner">
          <div>
            <h2>Ваш клуб ещё не на trenio.by?</h2>
            <p>Добавьте страницу бесплатно: направления, адрес, цена и контакт для записи.</p>
          </div>
          <Link to="/join/club">Добавить клуб</Link>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
