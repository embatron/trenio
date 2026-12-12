import { cityCatalogByName, cityCatalogBySlug, listCityCatalogPages } from "@/lib/catalog/city-pages";
import { BELARUS_CITIES, BELARUS_QUICK_CITIES, resolveBelarusCity } from "@/lib/catalog/city-taxonomy";

/** One frame lists at most this many cities in the address-less block. */
export const MAP_FRAME_CITY_CAP = 50;

/** Map search value that means every city, not a detected one. */
export const MAP_ALL_CITIES = "all";

/** How many city chips the map filter keeps in a fixed row. */
export const MAP_CITY_HINT_COUNT = 10;

/** The cities the map filter should show. `nationwide` is the explicit whole-country choice. */
export function explicitMapCities(param: string | undefined, detectedSlug: string | undefined): {
  slugs: string[];
  nationwide: boolean;
} {
  if (param === MAP_ALL_CITIES) return { slugs: [], nationwide: true };
  if (param) {
    const slugs: string[] = [];
    for (const part of param.split(",")) {
      const page = cityCatalogBySlug(part.trim());
      if (page && !slugs.includes(page.slug)) slugs.push(page.slug);
    }
    return { slugs, nationwide: false };
  }
  const detected = detectedSlug ? cityCatalogBySlug(detectedSlug) : null;
  return detected ? { slugs: [detected.slug], nationwide: false } : { slugs: [], nationwide: false };
}

/** The city the map filter should show. `nationwide` is the explicit whole-country choice. */
export function explicitMapCity(param: string | undefined, detectedSlug: string | undefined): {
  slug: string | null;
  nationwide: boolean;
} {
  const choice = explicitMapCities(param, detectedSlug);
  return { slug: choice.slugs[0] ?? null, nationwide: choice.nationwide };
}

/**
 * Cities with the most published trainers, busiest first.
 * The row stays that long: quieter catalog cities fill the rest and never move the leaders.
 */
export function rankRepresentedCities(
  rows: ReadonlyArray<{ city: string; total: number }>,
  limit = MAP_CITY_HINT_COUNT,
): string[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const named = namedBelarusCity(row.city);
    const page = named ? cityCatalogByName(named) : null;
    if (!page || !(row.total > 0)) continue;
    totals.set(page.name, (totals.get(page.name) ?? 0) + row.total);
  }
  const ranked = [...totals.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "ru"))
    .map(([name]) => name);
  if (ranked.length >= limit) return ranked.slice(0, limit);
  const rest = BELARUS_QUICK_CITIES.filter((name) => !ranked.includes(name));
  return [...ranked, ...rest].slice(0, limit);
}

export type MapCityFrame = {
  south: number;
  west: number;
  north: number;
  east: number;
  world?: boolean;
  wraps?: boolean;
};

function contains(lat: number, lng: number, frame: MapCityFrame) {
  if (lat < frame.south || lat > frame.north) return false;
  if (frame.world) return true;
  if (frame.wraps) return lng >= frame.west || lng <= frame.east;
  return lng >= frame.west && lng <= frame.east;
}

function foldCity(name: string) {
  return name.trim().toLowerCase().replaceAll("ё", "е");
}

/** A Belarus city from the full list, not only a city that has its own catalog page. */
function namedBelarusCity(raw: string): string | null {
  const folded = foldCity(raw);
  if (!folded) return null;
  const exact = BELARUS_CITIES.find((name) => foldCity(name) === folded);
  return exact ?? resolveBelarusCity(raw);
}

/**
 * Cities for the address-less list on this frame.
 * A chosen city stays that city, including a small one such as Марьина Горка.
 * Otherwise a city counts when its center lies in the frame, or a trainer with
 * a precise point in the frame belongs to it. The frame keeps at most 50 cities.
 */
export function mapFrameCities(cityName: string, frame: MapCityFrame, pinCities: string[] = []): string[] {
  const chosen = cityName.split(",").map((part) => part.trim()).filter(Boolean);
  if (chosen.length > 1) {
    const names: string[] = [];
    for (const part of chosen) {
      const named = namedBelarusCity(part);
      if (named && !names.includes(named)) names.push(named);
    }
    return names.slice(0, MAP_FRAME_CITY_CAP);
  }
  if (cityName.trim()) {
    const named = namedBelarusCity(cityName);
    return named ? [named] : [];
  }
  const names = new Set<string>();
  for (const city of listCityCatalogPages()) {
    if (contains(city.lat, city.lng, frame)) names.add(city.name);
  }
  for (const raw of pinCities) {
    const named = namedBelarusCity(raw);
    if (named) names.add(named);
  }
  const catalog = listCityCatalogPages().flatMap((city) => (names.has(city.name) ? [city.name] : []));
  const rest = [...names].filter((name) => !catalog.includes(name));
  return [...catalog, ...rest].slice(0, MAP_FRAME_CITY_CAP);
}
