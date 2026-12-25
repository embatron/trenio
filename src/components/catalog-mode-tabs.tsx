import { Link } from "@tanstack/react-router";

export type CatalogMode = "trainer" | "club";

const CSS = `
.catalog-mode { display: inline-flex; align-items: center; gap: 4px; padding: 4px; border-radius: 999px; background: rgba(var(--dark-rgb), 0.055); }
.catalog-mode a { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 8px 18px; border-radius: 999px; color: var(--muted); font-size: 14px; font-weight: var(--fw-title); text-decoration: none; cursor: pointer; }
.catalog-mode a:hover { color: var(--primary); }
.catalog-mode a.is-active { background: var(--white); color: var(--primary); box-shadow: 0 3px 12px rgba(var(--dark-rgb), 0.08); }
@media (max-width: 480px) { .catalog-mode { display: flex; width: 100%; } .catalog-mode a { flex: 1; padding-inline: 10px; } }
`;

export function CatalogModeTabs({
  mode,
  sport = "",
  location = "",
  audience = "adult",
  format = "individual",
}: {
  mode: CatalogMode;
  sport?: string;
  location?: string;
  audience?: "adult" | "child";
  format?: "individual" | "group";
}) {
  const search = { sport, location, audience, format };
  const clubFormat = format === "individual" || format === "group" ? format : "all";
  return (
    <nav className="catalog-mode" aria-label="Что ищем">
      <style>{CSS}</style>
      <Link
        to="/search"
        search={search}
        className={mode === "trainer" ? "is-active" : undefined}
        aria-current={mode === "trainer" ? "page" : undefined}
      >
        Тренеры
      </Link>
      <Link
        to="/clubs"
        search={{ ...search, format: clubFormat }}
        className={mode === "club" ? "is-active" : undefined}
        aria-current={mode === "club" ? "page" : undefined}
      >
        Клубы и секции
      </Link>
    </nav>
  );
}
