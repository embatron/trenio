import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";

import { CatalogEmpty } from "@/components/catalog-empty";
import { CatalogSearchForm } from "@/components/catalog-search-form";
import { CatalogTrainerCard } from "@/components/catalog-trainer-card";
import { TrainerCardSkeleton } from "@/components/shimmer-photo";
import { MapPeopleWindow } from "@/components/map-people-window";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { SportIcon } from "@/components/sport-icon";
import { TrainerCatalogMap } from "@/components/trainer-catalog-map";
import type { CatalogMapBounds, CatalogMapUser } from "@/components/trainer-catalog-map-view";
import {
  catalogSportById,
  catalogSportByName,
  catalogSportsFromQuery,
  filterCatalogSports,
  type CatalogSport,
} from "@/lib/catalog/catalog-sports";
import { cityCatalogByName, cityCatalogBySlug, listCityCatalogPages } from "@/lib/catalog/city-pages";
import { explicitMapCities, MAP_ALL_CITIES } from "@/lib/catalog/map-city";
import { leadCityNames } from "@/lib/catalog/search-city";
import { BELARUS_QUICK_CITIES, filterBelarusCities, resolveBelarusCity } from "@/lib/catalog/city-taxonomy";
import { MAP_CRUMB, MAP_DESCRIPTION, mapPageHead } from "@/lib/seo/pages";
import { TRAINER_FORMAT_OPTIONS } from "@/lib/catalog/published-trainers";
import { listMapAreaFn, listMapCityHintsFn, type MapAreaFeature, type MapTrainer } from "@/lib/catalog/map-trainers";
import { listPublishedSportCategories } from "@/lib/catalog/sport-taxonomy";
import { resolveVisitorPlaceFn, resolveVisitorPointFn, type VisitorPoint } from "@/lib/catalog/visitor-place";
import { shellCoordinates } from "@/lib/native/shell";
import { reportClientEvent } from "@/lib/log/client-reporter";
import { pluralRu } from "@/lib/ru-plural";

const MINSK: CatalogMapUser = { lat: 53.9006, lng: 27.559 };
const BELARUS_VIEW: CatalogMapUser = { lat: 53.7, lng: 28, zoom: 6 };

function MapListedCard({
  trainer,
  marked,
  city,
  onHover,
  fromSport,
}: {
  trainer: MapTrainer;
  marked: boolean;
  city: string;
  onHover: (slug: string | null | ((current: string | null) => string | null)) => void;
  fromSport?: string;
}) {
  useEffect(() => () => {
    onHover((current) => (current === trainer.slug ? null : current));
  }, [onHover, trainer.slug]);
  return (
    <div className="map-person">
      <CatalogTrainerCard
        marked={marked}
        onHover={onHover}
        fromSport={fromSport}
        photoWidth={320}
        photoHeight={320}
        photoSizes="(max-width: 359px) 92vw, (max-width: 719px) 46vw, 280px"
        trainer={{
          slug: trainer.slug,
          name: trainer.name,
          firstName: trainer.firstName,
          lastName: trainer.lastName,
          trusted: trainer.trusted,
          photo: trainer.photo,
          tags: trainer.tags,
          sports: trainer.sportSlugs.map((slug, index) => ({
            slug,
            parentSlug: trainer.sportParents[index] ?? slug,
            label: trainer.tags[index] ?? slug,
          })),
          citySlug: cityCatalogByName(trainer.city)?.slug ?? "",
          desc: "",
          rating: trainer.rating,
          reviews: trainer.reviews,
          city,
          price: trainer.price,
          experience: trainer.experience,
        }}
      />
    </div>
  );
}

export const Route = createFileRoute("/map")({
  validateSearch: (search: Record<string, unknown>): { sports?: string; city?: string } => ({
    sports: typeof search.sports === "string" ? search.sports : undefined,
    city: typeof search.city === "string" ? search.city : undefined,
  }),
  head: ({ match }) => {
    const sports = selectedMapSports(match.search.sports);
    const cityParam = match.search.city ?? "";
    return mapPageHead(sports.length > 0 || cityParam.length > 0);
  },
  loader: async () => {
    const [point, place, cities] = await Promise.all([
      resolveVisitorPointFn(),
      resolveVisitorPlaceFn(),
      listMapCityHintsFn(),
    ]);
    return { point, place, cities };
  },
  component: MapRoute,
});

function inBelarus(lat: number, lng: number) {
  return lat >= 51.2 && lat <= 56.2 && lng >= 23.1 && lng <= 32.8;
}

function visitorFocus(lat: number | null, lng: number | null): CatalogMapUser {
  if (lat == null || lng == null || !inBelarus(lat, lng)) return MINSK;
  return { lat, lng };
}

function selectedMapSports(value: string | undefined) {
  return catalogSportsFromQuery(value, 24);
}

function sportsFromSearchText(value: string): { sports: CatalogSport[]; unmatched: boolean } {
  const parts = value.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return { sports: [], unmatched: false };
  const sports: CatalogSport[] = [];
  for (const part of parts) {
    const sport = catalogSportByName(part);
    if (!sport) return { sports: [], unmatched: true };
    if (!sports.some((item) => item.id === sport.id)) sports.push(sport);
  }
  return { sports, unmatched: false };
}

function childCatalogSport(parentSlug: string, childSlug: string): CatalogSport | null {
  const direct = catalogSportById(childSlug);
  if (direct?.level === 2 && direct.parentSlug === parentSlug) return direct;
  return catalogSportById(`${parentSlug}/${childSlug}`);
}

const EXPERIENCE_OPTIONS = [
  { years: 1, label: "от 1 года" },
  { years: 3, label: "от 3 лет" },
  { years: 5, label: "от 5 лет" },
  { years: 10, label: "от 10 лет" },
] as const;

function toggleValue<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function cardCity(trainer: MapTrainer) {
  const cities = [...new Set(trainer.places.map((place) => place.city.trim()).filter(Boolean))];
  return cities.join(", ") || trainer.city;
}

function frameKey(frame: CatalogMapBounds) {
  const round = (value: number) => value.toFixed(3);
  return `${round(frame.south)},${round(frame.west)},${round(frame.north)},${round(frame.east)},${Math.round(frame.zoom)}`;
}

function pinKeyFor(lat: number, lng: number) {
  return `p:${lat.toFixed(5)},${lng.toFixed(5)}`;
}

function MapRoute() {
  const { point, place, cities } = Route.useLoaderData();
  const { sports, city } = Route.useSearch();
  const detected = city ? undefined : cityCatalogByName(place.cities[0]?.trim() ?? "")?.slug;
  const choice = explicitMapCities(city, detected);
  return (
    <CatalogMapScreen
      mode="map"
      sportsQuery={sports}
      citySlugs={choice.slugs}
      nationwide={choice.nationwide}
      cityHints={cities}
      visitor={point}
    />
  );
}

export function CatalogMapScreen({
  mode,
  sportsQuery,
  citySlugs = [],
  nationwide = false,
  cityHints = [],
  sportText = "",
  locationText = "",
  audience: audienceQuery = null,
  format: formatQuery = null,
  visitor,
}: {
  mode: "map" | "search";
  sportsQuery?: string;
  citySlugs?: string[];
  nationwide?: boolean;
  cityHints?: string[];
  sportText?: string;
  locationText?: string;
  audience?: "adult" | "child" | null;
  format?: "individual" | "group" | null;
  visitor: VisitorPoint;
}) {
  const navigate = useNavigate();
  const searchKey = mode === "map"
    ? `map:${sportsQuery ?? ""}:${citySlugs.join(",")}:${nationwide ? "all" : ""}`
    : `search:${sportText}:${locationText}:${audienceQuery ?? ""}:${formatQuery ?? ""}`;
  const fromUrl = useMemo(
    () => (mode === "map" ? { sports: selectedMapSports(sportsQuery), unmatched: false } : sportsFromSearchText(sportText)),
    [mode, sportsQuery, sportText],
  );
  const [sportOverride, setSportOverride] = useState<{ key: string; sports: CatalogSport[] } | null>(null);
  const selectedSports = sportOverride?.key === searchKey ? sportOverride.sports : fromUrl.sports;
  const unmatchedSport = mode === "search" && sportOverride?.key !== searchKey && fromUrl.unmatched;
  const resolvedCity = mode === "search" ? resolveBelarusCity(locationText) : null;
  const cityPages = mode === "map"
    ? citySlugs.flatMap((slug) => {
      const page = cityCatalogBySlug(slug);
      return page ? [page] : [];
    })
    : [];
  const cityPage = mode === "map"
    ? (cityPages.length === 1 ? cityPages[0] : null)
    : cityCatalogByName(resolvedCity ?? locationText);
  const cityName = mode === "map"
    ? cityPages.map((page) => page.name).join(",")
    : (resolvedCity ?? locationText.trim());
  const wholeCountry = mode === "map" ? nationwide : cityName.trim().length === 0;
  const point = visitor;
  const cityPoint: CatalogMapUser | null = cityPages.length === 1
    ? { lat: cityPages[0].lat, lng: cityPages[0].lng }
    : (cityPage ? { lat: cityPage.lat, lng: cityPage.lng } : null);
  const openingFocus = cityPages.length > 1 || wholeCountry
    ? BELARUS_VIEW
    : (cityPoint ?? visitorFocus(point.lat, point.lng));
  const cityPills = mode === "map"
    ? (cityHints.length > 0 ? cityHints : [...BELARUS_QUICK_CITIES])
    : leadCityNames(
      cityName ? [cityName] : [],
      listCityCatalogPages().slice(0, 5).map((city) => city.name),
    );
  const placeLabel = cityName.trim() || "Вся Беларусь";
  const [userPoint, setUserPoint] = useState<CatalogMapUser | null>(null);
  const [locating, setLocating] = useState(false);
  const [frame, setFrame] = useState<CatalogMapBounds | null>(null);
  const [features, setFeatures] = useState<MapAreaFeature[]>([]);
  const [rows, setRows] = useState<MapTrainer[]>([]);
  const [total, setTotal] = useState(0);
  const [matched, setMatched] = useState<number | null>(null);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [unlocated, setUnlocated] = useState<MapTrainer[]>([]);
  const [unlocatedTotal, setUnlocatedTotal] = useState(0);
  const [unlocatedNext, setUnlocatedNext] = useState<number | null>(null);
  const [areaReady, setAreaReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [priceSpan, setPriceSpan] = useState({ min: 0, max: 100 });
  const [cardSlug, setCardSlug] = useState<string | null>(null);
  const [pinSlugs, setPinSlugs] = useState<string[]>([]);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sportQuery, setSportQuery] = useState("");
  const [cityQuery, setCityQuery] = useState("");
  const citySuggestions = useMemo(
    () => (cityQuery.trim() ? filterBelarusCities(cityQuery, 8) : []),
    [cityQuery],
  );
  const [audience, setAudience] = useState<"self" | "child" | null>(mode === "search" ? (audienceQuery === "child" ? "child" : "self") : null);
  const [formats, setFormats] = useState<Array<"individual" | "group">>(mode === "search" && formatQuery ? [formatQuery] : []);
  const [minExperience, setMinExperience] = useState<number | null>(null);
  const [price, setPrice] = useState<{ min: number; max: number } | null>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const queryRef = useRef<Parameters<typeof listMapAreaFn>[0]["data"] | null>(null);
  const metaKeyRef = useRef("");
  const generationRef = useRef(0);
  const nextCursorRef = useRef<number | null>(null);
  const looseScrollRef = useRef(false);
  const unlocatedNextRef = useRef<number | null>(null);
  const loadingRef = useRef(false);
  const loadingMoreRef = useRef(false);
  nextCursorRef.current = nextCursor;
  unlocatedNextRef.current = unlocatedNext;
  loadingRef.current = loading;

  const onFrame = (next: CatalogMapBounds) => {
    setFrame((current) => (current && frameKey(current) === frameKey(next) ? current : next));
  };

  const onPinHover = (key: string | null) => {
    if (!key) {
      setPinSlugs((current) => (current.length === 0 ? current : []));
      return;
    }
    const pin = features.find((feature) => feature.kind === "pin" && feature.key === key);
    const fromPin = pin?.kind === "pin" ? pin.slugs : [];
    const fromRows = rows.flatMap((trainer) => (
      trainer.places.some((place) => pinKeyFor(place.lat, place.lng) === key) ? [trainer.slug] : []
    ));
    const slugs = [...new Set([...fromPin, ...fromRows])];
    setPinSlugs((current) => (
      current.length === slugs.length && current.every((slug, index) => slug === slugs[index]) ? current : slugs
    ));
  };

  const applySports = (next: CatalogSport[]) => {
    if (mode === "search") {
      setSportOverride({ key: searchKey, sports: next.slice(0, 24) });
      return;
    }
    const sports = next.slice(0, 24).map((sport) => sport.id).join(",");
    void navigate({
      to: "/map",
      search: {
        sports: sports || undefined,
        city: wholeCountry ? MAP_ALL_CITIES : cityPages.map((page) => page.slug).join(",") || undefined,
      },
      replace: true,
    });
  };

  const chooseCity = (slug: string | null) => {
    if (mode === "search") {
      const name = slug ? cityCatalogBySlug(slug)?.name ?? "" : "";
      void navigate({
        to: "/search",
        search: {
          sport: sportText,
          location: name,
          audience: audience === "child" ? "child" : "adult",
          format: formats.length === 1 ? formats[0] : undefined,
        },
        replace: true,
      });
      return;
    }
    const sports = selectedSports.map((sport) => sport.id).join(",");
    const current = cityPages.map((page) => page.slug);
    const next = !slug ? [] : current.includes(slug) ? current.filter((item) => item !== slug) : [...current, slug];
    void navigate({
      to: "/map",
      search: { sports: sports || undefined, city: next.length > 0 ? next.join(",") : MAP_ALL_CITIES },
      replace: true,
    });
  };

  const toggleSport = (sport: CatalogSport) => {
    const selected = selectedSports.some((item) => item.id === sport.id);
    if (selected) {
      applySports(selectedSports.filter((item) => item.id !== sport.id));
      return;
    }
    const withoutFamily = selectedSports.filter((item) => (
      sport.level === 1
        ? item.parentSlug !== sport.slug || item.level === 1
        : item.id !== sport.parentSlug
    ));
    applySports([...withoutFamily, sport]);
  };

  const priceBounds = priceSpan;
  const priceMin = Math.min(Math.max(price?.min ?? priceBounds.min, priceBounds.min), priceBounds.max - 1);
  const priceMax = Math.max(Math.min(price?.max ?? priceBounds.max, priceBounds.max), priceMin + 1);
  const extraActive = (audience != null ? 1 : 0)
    + (formats.length > 0 ? 1 : 0)
    + (minExperience != null ? 1 : 0)
    + (price != null ? 1 : 0);
  const filterCount = selectedSports.length + extraActive + (unmatchedSport ? 1 : 0)
    + (mode === "map" ? (wholeCountry ? 0 : cityPages.length) : (wholeCountry ? 0 : 1));
  const appliedFilters = [
    ...(mode === "map" && !wholeCountry && cityPages.length > 0
      ? cityPages.map((page) => ({ key: `city:${page.slug}`, label: page.name, fixed: false }))
      : [{ key: "city", label: placeLabel, fixed: wholeCountry }]),
    ...selectedSports.map((sport) => ({ key: `sport:${sport.id}`, label: sport.label, fixed: false })),
    ...(unmatchedSport && sportText.trim() ? [{ key: "sport:unmatched", label: sportText.trim(), fixed: false }] : []),
    ...(audience === "self" ? [{ key: "audience", label: "для себя", fixed: false }] : []),
    ...(audience === "child" ? [{ key: "audience", label: "для ребёнка", fixed: false }] : []),
    ...formats.flatMap((id) => {
      const label = TRAINER_FORMAT_OPTIONS.find((option) => option.id === id)?.label;
      return label ? [{ key: `format:${id}`, label, fixed: false }] : [];
    }),
    ...(minExperience == null ? [] : EXPERIENCE_OPTIONS.flatMap((option) => (
      option.years === minExperience ? [{ key: `exp:${option.years}`, label: option.label, fixed: false }] : []
    ))),
    ...(price != null ? [{ key: "price", label: `от ${priceMin} до ${priceMax} BYN`, fixed: false }] : []),
  ];
  const removeApplied = (key: string) => {
    if (key === "city") {
      chooseCity(null);
      return;
    }
    if (key.startsWith("city:")) {
      chooseCity(key.slice("city:".length));
      return;
    }
    if (key === "sport:unmatched") {
      applySports([]);
      return;
    }
    if (key.startsWith("sport:")) {
      const id = key.slice("sport:".length);
      applySports(selectedSports.filter((sport) => sport.id !== id));
      return;
    }
    if (key === "audience") setAudience(null);
    if (key === "price") setPrice(null);
    if (key.startsWith("exp:")) setMinExperience(null);
    if (key.startsWith("format:")) {
      const id = key.slice("format:".length);
      setFormats((current) => current.filter((item) => item !== id));
    }
  };
  const sportKey = unmatchedSport ? "__none__" : selectedSports.map((sport) => sport.id).join(",");
  const filterKey = [
    sportKey,
    cityName,
    audience ?? "",
    formats.join(","),
    minExperience ?? "",
    price ? `${priceMin}:${priceMax}` : "",
  ].join("|");

  useEffect(() => {
    if (!moreOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  useEffect(() => {
    if (mode !== "search") return;
    setSportOverride(null);
    setAudience(audienceQuery === "child" ? "child" : "self");
    setFormats(formatQuery ? [formatQuery] : []);
    setMinExperience(null);
    setPrice(null);
    setSportQuery("");
    setMoreOpen(false);
  }, [searchKey, mode, audienceQuery, formatQuery]);

  const resetFilters = () => {
    setAudience(null);
    setFormats([]);
    setMinExperience(null);
    setPrice(null);
    setSportQuery("");
    setCityQuery("");
    if (selectedSports.length > 0) applySports([]);
  };

  const pickCity = (name: string) => {
    const slug = cityCatalogByName(name)?.slug;
    if (slug && !cityPages.some((page) => page.slug === slug)) chooseCity(slug);
    setCityQuery("");
  };

  const pickSport = (sport: CatalogSport) => {
    if (!selectedSports.some((item) => item.id === sport.id)) toggleSport(sport);
    setSportQuery("");
  };
  const emptyTitle = mode === "search" && matched === 0
    ? "Ничего не нашлось"
    : matched === 0
    ? extraActive > 0
      ? "По этим фильтрам никого нет"
      : cityPages.length === 1 && selectedSports.length > 0
        ? `В ${cityPages[0].locative} в этом направлении никого нет`
        : cityPages.length === 1
          ? `В ${cityPages[0].locative} никого нет`
          : cityPages.length > 1
            ? "В выбранных городах никого нет"
            : cityPage && selectedSports.length > 0
        ? `В ${cityPage.locative} в этом направлении никого нет`
        : cityPage
          ? `В ${cityPage.locative} никого нет`
          : selectedSports.length > 0
            ? "В этом направлении никого нет"
            : "На карте пока нет мест с координатами"
    : "В этой области карты никого нет";

  useEffect(() => {
    if (!frame) return;
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    looseScrollRef.current = false;
    loadingRef.current = true;
    setLoading(true);
    const wantMeta = metaKeyRef.current !== filterKey;
    const payload = {
      south: frame.south,
      west: frame.west,
      north: frame.north,
      east: frame.east,
      zoom: frame.zoom,
      sports: sportKey ? sportKey.split(",") : [],
      city: cityName,
      audience,
      formats,
      minExperience,
      priceMin: price ? priceMin : null,
      priceMax: price ? priceMax : null,
      cursor: 0,
      includeFeatures: true,
      meta: wantMeta,
    };
    const timer = window.setTimeout(() => {
      void listMapAreaFn({ data: payload })
        .then((area) => {
          if (generationRef.current !== generation) return;
          queryRef.current = payload;
          setFeatures(area.features);
          setRows(area.trainers);
          setTotal(area.total);
          setNextCursor(area.nextCursor);
          setUnlocated(area.unlocated);
          setUnlocatedTotal(area.unlocatedTotal);
          setUnlocatedNext(area.unlocatedNextCursor);
          if (wantMeta) {
            metaKeyRef.current = filterKey;
            setMatched(area.matched);
            setPriceSpan((current) => (
              current.min === area.priceMin && current.max === area.priceMax
                ? current
                : { min: area.priceMin, max: area.priceMax }
            ));
          }
          setLoadError(false);
          setAreaReady(true);
        })
        .catch(() => {
          if (generationRef.current !== generation) return;
          setLoadError(true);
          setAreaReady(true);
        })
        .finally(() => {
          if (generationRef.current === generation) setLoading(false);
        });
    }, 280);
    return () => {
      window.clearTimeout(timer);
      if (generationRef.current === generation) loadingRef.current = false;
    };
  }, [frame, filterKey]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      const payload = queryRef.current;
      const frameCursor = nextCursorRef.current;
      const looseCursor = unlocatedNextRef.current;
      const list = frameCursor != null ? "frame" as const : looseCursor != null ? "unlocated" as const : null;
      const cursor = list === "frame" ? frameCursor : looseCursor;
      if (list == null || cursor == null || !payload || loadingRef.current || loadingMoreRef.current) return;
      const generation = generationRef.current;
      loadingMoreRef.current = true;
      setLoadingMore(true);
      void listMapAreaFn({ data: { ...payload, cursor, includeFeatures: false, list } })
        .then((area) => {
          if (generationRef.current !== generation) return;
          if (list === "unlocated") {
            setUnlocated((current) => {
              const seen = new Set(current.map((trainer) => trainer.slug));
              return [...current, ...area.unlocated.filter((trainer) => !seen.has(trainer.slug))];
            });
            setUnlocatedNext(area.unlocatedNextCursor);
            return;
          }
          setRows((current) => {
            const seen = new Set(current.map((trainer) => trainer.slug));
            return [...current, ...area.trainers.filter((trainer) => !seen.has(trainer.slug))];
          });
          setNextCursor(area.nextCursor);
        })
        .catch(() => {
          if (generationRef.current === generation) setLoadError(true);
        })
        .finally(() => {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        });
    }, { rootMargin: "280px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [areaReady, rows.length, nextCursor, unlocated.length, unlocatedNext]);

  useEffect(() => {
    if (!looseScrollRef.current || nextCursor != null || unlocatedTotal === 0) return;
    const target = document.getElementById("map-unlocated");
    if (!target) return;
    looseScrollRef.current = false;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    target.scrollIntoView({ behavior: motion, block: "start" });
  }, [nextCursor, unlocatedTotal, unlocated.length]);

  const scrollToUnlocated = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    if (nextCursorRef.current == null) {
      document.getElementById("map-unlocated")?.scrollIntoView({ behavior: motion, block: "start" });
      return;
    }
    const payload = queryRef.current;
    if (!payload) return;
    looseScrollRef.current = true;
    const generation = generationRef.current;
    const pull = async () => {
      let cursor = nextCursorRef.current;
      while (cursor != null && looseScrollRef.current && generationRef.current === generation) {
        while ((loadingRef.current || loadingMoreRef.current) && generationRef.current === generation) {
          await new Promise((resolve) => window.setTimeout(resolve, 40));
        }
        if (!looseScrollRef.current || generationRef.current !== generation) return;
        cursor = nextCursorRef.current;
        if (cursor == null) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
        try {
          const area = await listMapAreaFn({ data: { ...payload, cursor, includeFeatures: false, list: "frame" } });
          if (generationRef.current !== generation) return;
          setRows((current) => {
            const seen = new Set(current.map((trainer) => trainer.slug));
            return [...current, ...area.trainers.filter((trainer) => !seen.has(trainer.slug))];
          });
          nextCursorRef.current = area.nextCursor;
          setNextCursor(area.nextCursor);
          cursor = area.nextCursor;
        } catch {
          if (generationRef.current === generation) setLoadError(true);
          looseScrollRef.current = false;
          return;
        } finally {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        }
      }
    };
    void pull();
  };

  const highlightKeys = useMemo(() => {
    if (!cardSlug) return [];
    const trainer = rows.find((item) => item.slug === cardSlug);
    const fromRows = trainer?.places.map((place) => pinKeyFor(place.lat, place.lng)) ?? [];
    const fromPins = features.flatMap((feature) => (
      feature.kind === "pin" && feature.slugs.includes(cardSlug) ? [feature.key] : []
    ));
    return [...new Set([...fromRows, ...fromPins])];
  }, [cardSlug, rows, features]);

  const locate = () => {
    const note = (message: string) => {
      reportClientEvent({
        domain: "map",
        level: "warn",
        action: "map.locate",
        message,
        route: window.location.pathname,
      });
    };
    const apply = (lat: number, lng: number) => {
      if (!inBelarus(lat, lng)) {
        setUserPoint(null);
        note("Точка вне Беларуси.");
        return;
      }
      setUserPoint({ lat, lng });
    };
    setLocating(true);
    void shellCoordinates().then((shell) => {
      if (shell === "denied") {
        setLocating(false);
        note("Браузер не разрешил местоположение.");
        return;
      }
      if (shell !== "skip") {
        setLocating(false);
        apply(shell.lat, shell.lng);
        return;
      }
      if (!navigator.geolocation) {
        setLocating(false);
        note("Браузер не сообщает местоположение.");
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocating(false);
          apply(position.coords.latitude, position.coords.longitude);
        },
        (error) => {
          setLocating(false);
          note(error.code === 1 ? "Браузер не разрешил местоположение." : "Браузер не передал координаты.");
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
      );
    });
  };

  const headerSport = selectedSports.length === 1
    ? selectedSports[0].label
    : mode === "search" && selectedSports.length === 0
      ? sportText
      : "";
  const headerLocation = mode === "search" ? (cityName || cityPage?.name) : cityPage?.name;
  const queryLabel = [sportText, locationText].filter(Boolean).join(" · ");
  const sportHints = sportQuery.trim() ? filterCatalogSports(sportQuery, 8) : [];

  return (
    <div className="page-shell map-page">
      <style dangerouslySetInnerHTML={{ __html: PAGE_CSS }} />
      <SiteHeader
        middleSlot={(
          <CatalogSearchForm
            key={`${mode}:${headerLocation ?? ""}:${headerSport}`}
            variant="header"
            sport={headerSport}
            location={headerLocation || undefined}
            audience={mode === "search" ? (audience === "child" ? "child" : "adult") : undefined}
          />
        )}
      />
      <main>
        <section className="map-hero">
          <div className="layout-container">
            <nav className="map-crumbs" aria-label="Хлебные крошки">
              <Link to="/" activeOptions={{ exact: true }}>Главная</Link>
              <span aria-hidden="true">/</span>
              <span className="is-current" aria-current="page">{mode === "search" ? "Поиск" : MAP_CRUMB}</span>
            </nav>
            <h1>
              {mode === "search"
                ? queryLabel
                  ? <>Результаты по запросу <em>«{queryLabel}»</em></>
                  : "Поиск тренера"
                : "Тренеры на карте"}
            </h1>
            <p>
              {mode === "search"
                ? "Карта и карточки по этому запросу. Наведите на метку — подсказка, на карточку — его метки. Если точек много, они собираются в группы."
                : cityPages.length === 1
                ? `Места в ${cityPages[0].locative}. Наведите на метку — подсказка, на карточку — его метки. Если точек много, они собираются в группы.`
                : cityPages.length > 1
                ? "Места в выбранных городах. Наведите на метку — подсказка, на карточку — его метки. Если точек много, они собираются в группы."
                : wholeCountry
                ? "Тренеры по всей Беларуси. Наведите на метку — подсказка, на карточку — его метки. Если точек много, они собираются в группы."
                : MAP_DESCRIPTION}
            </p>
            {mode === "search" ? (
              <div className="map-hero__search">
                <CatalogSearchForm
                  key={`hero:${headerLocation ?? ""}:${headerSport}:${audience ?? ""}:${formatQuery ?? ""}`}
                  variant="hero"
                  sport={headerSport}
                  location={headerLocation || undefined}
                  audience={audience === "child" ? "child" : "adult"}
                  format={formatQuery === "group" ? "group" : "individual"}
                />
              </div>
            ) : null}
          </div>
        </section>
        <div className="layout-container map-tax">
          <div className="map-more" ref={moreRef}>
            <div className="map-more__bar">
              <button
                type="button"
                className={`map-more__toggle${moreOpen ? " is-open" : ""}`}
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((open) => !open)}
              >
                Фильтры
                {filterCount > 0 ? <span className="map-more__count">{filterCount}</span> : null}
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              {appliedFilters.length > 0 ? (
                <ul className="map-more__applied" aria-label="Отмеченные фильтры">
                  {appliedFilters.map((item) => (
                    <li key={item.key} className={item.fixed ? "is-fixed" : undefined}>
                      <span>{item.label}</span>
                      {item.fixed ? null : (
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
            {moreOpen ? (
              <div className="map-more__panel">
                <div className="map-more__group">
                  <h2>Город</h2>
                  {mode === "map" ? (
                    <div className="map-filter__search">
                      <input
                        type="text"
                        value={cityQuery}
                        placeholder="Название города"
                        aria-label="Город"
                        autoComplete="off"
                        onChange={(event) => setCityQuery(event.target.value)}
                      />
                    </div>
                  ) : null}
                  {mode === "map" && cityQuery.trim() ? (
                    <ul className="map-filter__suggest" aria-label="Подсказки городов">
                      {citySuggestions.map((name) => (
                        <li key={name}>
                          <button type="button" onClick={() => pickCity(name)}>
                            <span>{name}</span>
                          </button>
                        </li>
                      ))}
                      {citySuggestions.length === 0 ? <li className="map-filter__empty">Такого города нет</li> : null}
                    </ul>
                  ) : null}
                  <div className="map-more__opts" role="group" aria-label="Город">
                    <button
                      type="button"
                      className={`map-more__pill${wholeCountry ? " is-active" : ""}`}
                      aria-pressed={wholeCountry}
                      onClick={() => chooseCity(null)}
                    >
                      Вся Беларусь
                    </button>
                    {cityPills.map((name) => {
                      const slug = cityCatalogByName(name)?.slug;
                      const active = mode === "map"
                        ? cityPages.some((page) => page.name === name)
                        : cityName === name;
                      return (
                        <button
                          key={name}
                          type="button"
                          className={`map-more__pill${active ? " is-active" : ""}`}
                          aria-pressed={active}
                          onClick={() => {
                            if (slug) chooseCity(slug);
                          }}
                        >
                          {name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="map-more__group">
                  <h2>Вид спорта</h2>
                  <div className="map-filter__search">
                    <input
                      type="text"
                      value={sportQuery}
                      placeholder="Название вида"
                      aria-label="Вид спорта"
                      autoComplete="off"
                      onChange={(event) => setSportQuery(event.target.value)}
                    />
                  </div>
                  {sportQuery.trim() ? (
                    <ul className="map-filter__suggest" aria-label="Подсказки видов спорта">
                      {sportHints.map((sport) => (
                        <li key={sport.id}>
                          <button type="button" onClick={() => pickSport(sport)}>
                            <span>{sport.label}</span>
                            {sport.level === 2 ? <small>{sport.parentLabel}</small> : null}
                          </button>
                        </li>
                      ))}
                      {sportHints.length === 0 ? <li className="map-filter__empty">Такого вида нет</li> : null}
                    </ul>
                  ) : null}
                  <div className="map-filter__directions" role="group" aria-label="Направления">
                    {listPublishedSportCategories().map((category) => {
                      const parent = catalogSportById(category.slug);
                      if (!parent) return null;
                      const parentOn = selectedSports.some((sport) => sport.id === parent.id);
                      return (
                        <button
                          key={category.slug}
                          type="button"
                          className={`map-tax__btn${parentOn ? " is-active" : ""}`}
                          aria-pressed={parentOn}
                          onClick={() => toggleSport(parent)}
                        >
                          {category.featuredImage ? (
                            <img src={category.featuredImage} alt="" width={20} height={20} />
                          ) : (
                            <SportIcon iconKey={category.iconKey} width={18} height={18} />
                          )}
                          {category.label}
                        </button>
                      );
                    })}
                  </div>
                  {listPublishedSportCategories().flatMap((category) => {
                    const opened = selectedSports.some((sport) => (
                      sport.level === 1 ? sport.slug === category.slug : sport.parentSlug === category.slug
                    ));
                    return opened && category.children.length > 0 ? [category] : [];
                  }).map((category, _index, openBranches) => (
                    <div key={category.slug} className="map-filter__branch">
                      {openBranches.length > 1 ? <h3>{category.label}</h3> : null}
                      <div className="map-filter__children">
                        {category.children.map((child) => {
                          const sport = childCatalogSport(category.slug, child.slug);
                          if (!sport) return null;
                          const active = selectedSports.some((item) => item.id === sport.id);
                          return (
                            <button
                              key={sport.id}
                              type="button"
                              className={`map-more__pill${active ? " is-active" : ""}`}
                              aria-pressed={active}
                              onClick={() => toggleSport(sport)}
                            >
                              {child.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="map-more__group">
                  <h2>Ищу тренера</h2>
                  <div className="map-more__opts">
                    {(
                      [
                        { v: "self" as const, l: "для себя" },
                        { v: "child" as const, l: "для ребёнка" },
                      ]
                    ).map((option) => (
                      <button
                        key={option.v}
                        type="button"
                        className={`map-more__pill${audience === option.v ? " is-active" : ""}`}
                        aria-pressed={audience === option.v}
                        onClick={() => setAudience((current) => (current === option.v ? null : option.v))}
                      >
                        {option.l}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="map-more__group">
                  <h2>Формат</h2>
                  <div className="map-more__opts">
                    {TRAINER_FORMAT_OPTIONS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        className={`map-more__pill${formats.includes(option.id) ? " is-active" : ""}`}
                        aria-pressed={formats.includes(option.id)}
                        onClick={() => setFormats((current) => toggleValue(current, option.id))}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="map-more__group">
                  <h2>Цена, BYN</h2>
                  <div className="map-price__values">
                    <div>
                      <span>от</span>
                      <b>{priceMin}</b>
                    </div>
                    <div>
                      <span>до</span>
                      <b>{priceMax}</b>
                    </div>
                  </div>
                  <div className="map-price__slider">
                    <div className="map-price__track" />
                    <div
                      className="map-price__fill"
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
                      aria-label="Цена от"
                      onChange={(event) => setPrice({ min: Math.min(Number(event.target.value), priceMax - 1), max: priceMax })}
                    />
                    <input
                      type="range"
                      min={priceBounds.min}
                      max={priceBounds.max}
                      value={priceMax}
                      aria-label="Цена до"
                      onChange={(event) => setPrice({ min: priceMin, max: Math.max(Number(event.target.value), priceMin + 1) })}
                    />
                  </div>
                  <div className="map-price__bounds">
                    <span>{priceBounds.min} BYN</span>
                    <span>{priceBounds.max} BYN</span>
                  </div>
                </div>
                <div className="map-more__group">
                  <h2>Опыт</h2>
                  <div className="map-more__opts">
                    {EXPERIENCE_OPTIONS.map((option) => (
                      <button
                        key={option.years}
                        type="button"
                        className={`map-more__pill${minExperience === option.years ? " is-active" : ""}`}
                        aria-pressed={minExperience === option.years}
                        onClick={() => setMinExperience((current) => (current === option.years ? null : option.years))}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
                <button type="button" className="map-more__reset" onClick={resetFilters} disabled={filterCount === 0}>
                  Сбросить
                </button>
              </div>
            ) : null}
          </div>
        </div>
        <section className="map-board">
          <div className="layout-container">
            <div className="map-stage">
              <div className="map-stage__map">
                <TrainerCatalogMap
                  features={features}
                  user={userPoint}
                  focus={openingFocus}
                  highlightKeys={highlightKeys}
                  onPinHover={onPinHover}
                  located={userPoint != null}
                  locating={locating}
                  onLocate={locate}
                  onBounds={onFrame}
                  showEmpty={areaReady && !loading && features.length === 0 && unlocatedTotal === 0}
                  loading={loading && features.length > 0}
                  empty={(
                    <div>
                      <p>{loadError ? "Не удалось загрузить этот кадр." : `${emptyTitle}.`}</p>
                    </div>
                  )}
                />
              </div>
              <div className="map-stage__list">
                {loadError && areaReady && (rows.length > 0 || unlocatedTotal > 0) ? (
                  <p className="map-loading">Не удалось обновить кадр. Показан предыдущий.</p>
                ) : null}
                <div className="map-count">
                  {areaReady ? (
                    <>
                      Найдено <b>{total + unlocatedTotal}</b> {pluralRu(total + unlocatedTotal, "тренер", "тренера", "тренеров")}
                      {" · "}
                      {placeLabel}
                      {unlocatedTotal > 0 ? (
                        <>
                          {" ("}
                          <a href="#map-unlocated" className="map-count__loose" onClick={scrollToUnlocated}>
                            {unlocatedTotal} без точного адреса
                          </a>
                          {")"}
                        </>
                      ) : null}
                    </>
                  ) : mode === "search" ? "Ищем тренеров" : "Загружаем тренеров в этом кадре"}
                </div>
                {!areaReady ? (
                  <div className="map-people" aria-hidden="true">
                    {Array.from({ length: 6 }, (_, index) => <TrainerCardSkeleton key={index} />)}
                  </div>
                ) : rows.length === 0 && unlocatedTotal === 0 ? (
                  loadError ? (
                    <div className="cat-empty">
                      <h3>Не удалось загрузить тренеров</h3>
                      <p>Проверьте сеть и подвиньте карту ещё раз.</p>
                    </div>
                  ) : (
                    <CatalogEmpty title={emptyTitle} />
                  )
                ) : (
                  <>
                    {rows.length > 0 ? (
                      <MapPeopleWindow count={rows.length}>
                        {(start, end) => rows.slice(start, end).map((trainer) => {
                          const fromSport = selectedSports.length === 1 && selectedSports[0].level === 2
                            ? selectedSports[0].slug
                            : undefined;
                          return (
                            <MapListedCard
                              key={trainer.slug}
                              trainer={trainer}
                              marked={pinSlugs.includes(trainer.slug)}
                              city={cardCity(trainer)}
                              onHover={setCardSlug}
                              fromSport={fromSport}
                            />
                          );
                        })}
                      </MapPeopleWindow>
                    ) : null}
                    {nextCursor == null && unlocatedTotal > 0 ? (
                      <>
                        <h2 id="map-unlocated" className="map-unlocated">
                          У <b>{unlocatedTotal}</b> {pluralRu(unlocatedTotal, "адреса", "адресов", "адресов")} не указан точный адрес
                        </h2>
                        <MapPeopleWindow count={unlocated.length}>
                          {(start, end) => unlocated.slice(start, end).map((trainer) => {
                            const fromSport = selectedSports.length === 1 && selectedSports[0].level === 2
                              ? selectedSports[0].slug
                              : undefined;
                            return (
                              <MapListedCard
                                key={trainer.slug}
                                trainer={trainer}
                                marked={false}
                                city={cardCity(trainer)}
                                onHover={setCardSlug}
                                fromSport={fromSport}
                              />
                            );
                          })}
                        </MapPeopleWindow>
                      </>
                    ) : null}
                    {nextCursor != null || unlocatedNext != null ? <div ref={sentinelRef} className="map-sentinel" /> : null}
                    {loadingMore ? (
                      <div className="map-people" aria-hidden="true">
                        <TrainerCardSkeleton />
                        <TrainerCardSkeleton />
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

const PAGE_CSS = `
.map-page { background: var(--white); overflow-anchor: none; }
.map-hero { padding-top: 12px; }
.map-hero .layout-container { display: grid; gap: 8px; }
.map-crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; font-size: 13px; line-height: 1.3; color: var(--muted); }
.map-crumbs a { color: var(--muted); text-decoration: none; }
.map-crumbs a:hover { color: var(--primary); }
.map-hero h1 { margin: 0; font-size: var(--fs-page); line-height: 1.15; letter-spacing: var(--tracking-heading); font-weight: var(--fw-heading); color: var(--dark); }
.map-hero p { margin: 0; font-size: var(--fs-meta); line-height: 1.45; color: var(--muted); max-width: 68ch; }
.map-hero em { font-style: normal; color: var(--primary); }
.map-hero__search { width: 100%; margin-top: 8px; }
@media (min-width: 768px) {
  .map-hero__search { display: none; }
}
.map-tax { position: relative; z-index: 5; margin-top: 16px; display: grid; gap: 12px; }
.map-more { position: relative; }
.map-more__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
.map-more__applied { list-style: none; display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; min-width: 0; }
.map-more__applied li { display: inline-flex; align-items: center; min-height: 44px; padding-left: 12px; border-radius: 999px; background: rgba(var(--primary-rgb), 0.1); color: var(--primary); }
.map-more__applied li.is-fixed { padding-right: 12px; }
.map-more__applied li span { font-size: 13px; font-weight: var(--fw-title); line-height: 1.2; }
.map-more__applied button { width: 44px; height: 44px; padding: 0; border: 0; border-radius: 999px; background: transparent; color: inherit; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.map-more__applied button svg { width: 14px; height: 14px; stroke: currentColor; stroke-width: var(--icon-stroke); fill: none; stroke-linecap: round; }
.map-more__applied button:hover { color: var(--primary-dark); }
.map-more__toggle { min-height: 44px; display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border: 1px solid var(--line); border-radius: 999px; background: var(--white); color: var(--dark); font: inherit; font-size: 14px; font-weight: var(--fw-ui); cursor: pointer; }
.map-more__toggle:hover, .map-more__toggle.is-open { border-color: var(--primary); color: var(--primary); }
.map-more__toggle svg { width: 18px; height: 18px; stroke: currentColor; stroke-width: var(--icon-stroke); fill: none; stroke-linecap: round; stroke-linejoin: round; transition: transform 0.16s ease; }
.map-more__toggle.is-open svg { transform: rotate(180deg); }
.map-more__count { min-width: 22px; height: 22px; padding: 0 6px; border-radius: 999px; background: var(--primary); color: #fff; font-size: 12px; font-weight: var(--fw-title); line-height: 22px; text-align: center; }
.map-more__panel { position: relative; z-index: 5; display: grid; gap: 16px; margin-top: 8px; padding: 16px; max-height: min(70vh, 720px); overflow: auto; border: 1px solid rgba(var(--primary-rgb), 0.22); border-radius: 16px; background: var(--white); box-shadow: 0 16px 36px rgba(var(--primary-rgb), 0.16); }
.map-filter__search input { width: 100%; min-height: 44px; padding: 10px 12px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--white); color: var(--dark); font: inherit; font-size: 14px; font-weight: var(--fw-ui); }
.map-filter__directions, .map-filter__children, .map-more__opts { display: flex; flex-wrap: wrap; gap: calc(6px * 0.9); }
.map-filter__branch { display: grid; gap: 8px; }
.map-filter__branch h3 { margin: 0; font-size: 13px; font-weight: var(--fw-title); color: var(--muted); }
.map-filter__suggest { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.map-filter__suggest button { width: 100%; min-height: 44px; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px; border: 0; border-radius: var(--radius-control); background: var(--light-bg); color: var(--dark); font: inherit; font-size: 14px; font-weight: var(--fw-title); text-align: left; cursor: pointer; }
.map-filter__suggest small { color: var(--muted); font-size: 11px; font-weight: var(--fw-ui); }
.map-filter__empty { min-height: 36px; display: flex; align-items: center; padding: 0 10px; color: var(--muted); font-size: 13px; }
.map-more__group { display: grid; gap: 8px; }
.map-more__group h2 { margin: 0; font-size: 14px; font-weight: var(--fw-title); letter-spacing: 0.01em; line-height: 1.2; color: var(--muted); }
.map-more__pill { min-height: 44px; padding: 8px 14px; border: 1px solid transparent; border-radius: 999px; background: var(--light-bg); color: var(--dark); font: inherit; font-size: 14px; font-weight: var(--fw-ui); cursor: pointer; }
.map-more__pill:hover { background: rgba(var(--primary-rgb), 0.08); }
.map-more__pill.is-active { background: var(--primary); color: #fff; }
.map-more__reset { justify-self: start; width: 100%; min-height: 44px; padding: 10px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--white); color: var(--dark); font: inherit; font-size: 14px; font-weight: var(--fw-heading); cursor: pointer; }
.map-more__reset:hover:not(:disabled) { border-color: var(--primary); color: var(--primary); }
.map-more__reset:disabled { color: var(--muted); cursor: default; }
.map-price__values { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 13px; color: var(--dark); }
.map-price__values div:last-child { text-align: right; }
.map-price__values span { display: block; color: var(--muted); font-size: 10px; letter-spacing: 0.05em; text-transform: uppercase; }
.map-price__values b { font-size: 14px; font-weight: var(--fw-title); color: var(--ink); }
.map-price__slider { position: relative; height: 44px; margin: 0 10px; }
.map-price__track { position: absolute; left: 0; right: 0; top: 50%; height: 4px; transform: translateY(-50%); background: var(--line); border-radius: 999px; }
.map-price__fill { position: absolute; top: 50%; height: 4px; transform: translateY(-50%); background: var(--primary); border-radius: 999px; }
.map-price__slider input[type="range"] { position: absolute; left: -10px; right: -10px; top: 0; width: calc(100% + 20px); height: 44px; appearance: none; background: transparent; pointer-events: none; margin: 0; }
.map-price__slider input[type="range"]::-webkit-slider-thumb { appearance: none; width: 28px; height: 28px; border-radius: 50%; background: var(--white); border: 2px solid var(--primary); box-shadow: 0 2px 8px rgba(var(--dark-rgb), 0.18); cursor: pointer; pointer-events: auto; }
.map-price__slider input[type="range"]::-moz-range-thumb { width: 28px; height: 28px; border-radius: 50%; background: var(--white); border: 2px solid var(--primary); box-shadow: 0 2px 8px rgba(var(--dark-rgb), 0.18); cursor: pointer; pointer-events: auto; }
.map-price__slider input[type="range"]::-moz-range-track { background: transparent; }
.map-price__bounds { display: flex; justify-content: space-between; color: var(--muted); font-size: 11px; margin-top: 6px; }
.map-tax__btn { flex: 0 0 auto; min-height: 44px; display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px 6px 8px; border: 1px solid transparent; border-radius: 999px; background: var(--light-bg); color: var(--dark); font: inherit; font-size: 14px; font-weight: var(--fw-ui); white-space: nowrap; cursor: pointer; }
.map-tax__btn img { width: 20px; height: 20px; flex: 0 0 auto; object-fit: contain; display: block; }
.map-tax__btn svg { width: 18px; height: 18px; flex: 0 0 auto; }
.map-tax__btn:hover { background: rgba(var(--primary-rgb), 0.08); }
.map-tax__btn.is-active { background: var(--primary); color: #fff; }
.map-tax__btn.is-active img { filter: brightness(0) invert(1); }
.map-board { padding-top: 16px; padding-bottom: 28px; }
.map-board .layout-container { display: grid; gap: 12px; }
.map-stage { display: grid; gap: var(--layout-gap); align-items: start; }
.map-stage__map, .map-stage__list { min-width: 0; }
.map-count { margin: 0 0 12px; font-size: 15px; color: var(--muted); font-weight: var(--fw-ui); }
.map-count b { color: var(--dark); font-weight: var(--fw-title); }
.map-count__loose { color: inherit; font-weight: var(--fw-body); text-decoration-line: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.map-count__loose:hover { color: var(--primary); }
.map-unlocated { margin: 22px 0 12px; font-size: 15px; line-height: 1.35; letter-spacing: 0; color: var(--muted); font-weight: var(--fw-ui); scroll-margin-top: calc(var(--header-clearance) + 12px); }
.map-unlocated b { color: var(--dark); font-weight: var(--fw-title); }
.map-people { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--layout-gap); }
.map-people-frame { position: relative; }
.map-people-frame > .map-people { position: absolute; top: 0; left: 0; right: 0; }
.map-person { min-width: 0; contain: layout; }
.map-sentinel { height: 1px; }
.map-loading { margin: 12px 0 0; color: var(--muted); font-size: 14px; }
.map-people .trainer-card { transition: border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease, color 0.18s ease; }
.map-people .trainer-card__media { aspect-ratio: 1 / 1; }
.map-people .trainer-card__photo { position: absolute; inset: 0; width: 100%; height: 100%; }
.map-people .trainer-card__body { gap: 4px; padding: 9px 10px 11px; }
.map-people .trainer-card__name { font-size: 13px; line-height: 1.15; letter-spacing: 0; }
.map-people .trainer-name { flex-direction: column; align-items: flex-start; gap: 0; min-height: calc(2 * 1.15em); }
.map-people .trainer-card__sport {
  font-size: var(--fs-caption); line-height: 1.3; font-weight: var(--fw-body);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  overflow: hidden; min-height: calc(2 * 1.3em);
}
.map-people .trainer-card__location { min-width: 0; }
.map-people .trainer-card__location span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.map-people .trainer-card__price { font-size: 13px; }
.map-people .trainer-card__footer { margin-top: 0; padding-top: 7px; }
.map-people .trainer-card__actions { top: 2px; right: 2px; gap: 0; }
.map-people .trainer-card__like,
.map-people .trainer-card__save,
.map-people .trainer-card__write,
.map-people .trainer-card__share {
  width: 33px; height: 33px; background: transparent; box-shadow: none;
}
.map-people .trainer-card__like svg,
.map-people .trainer-card__save svg,
.map-people .trainer-card__write svg,
.map-people .trainer-card__share svg {
  width: 23px; height: 23px; padding: 5px; border-radius: 50%; box-sizing: border-box;
  background: rgba(255, 255, 255, 0.92); box-shadow: 0 4px 12px rgba(var(--dark-rgb), 0.12);
}
.map-people .trainer-card.is-marked { border-color: var(--primary); background: var(--primary); color: #fff; box-shadow: 0 12px 28px rgba(var(--primary-rgb), 0.28); }
.map-people .trainer-card.is-marked .trainer-card__name,
.map-people .trainer-card.is-marked:hover .trainer-card__name,
.map-people .trainer-card.is-marked:focus-visible .trainer-card__name,
.map-people .trainer-card.is-marked .trainer-card__sport,
.map-people .trainer-card.is-marked .trainer-card__price,
.map-people .trainer-card.is-marked .trainer-card__price small,
.map-people .trainer-card.is-marked .trainer-card__location,
.map-people .trainer-card.is-marked .trainer-card__rating,
.map-people .trainer-card.is-marked .trainer-card__rating span { color: #fff; }
.map-people .trainer-card.is-marked .trainer-card__footer { border-top-color: rgba(255, 255, 255, 0.35); }
.map-people .trainer-card.is-marked .trainer-card__rating svg { fill: #fff; stroke: #fff; }
.cat-empty { padding: 28px 16px; text-align: center; border-radius: var(--card-radius); border: 1px solid rgba(var(--primary-rgb), 0.16); background: rgba(var(--primary-rgb), 0.04); display: grid; gap: 8px; justify-items: center; }
.cat-empty h3 { margin: 0; font-size: 20px; font-weight: var(--fw-heading); color: var(--dark); }
.cat-empty p { margin: 0; color: var(--muted); font-size: 14px; }
@media (max-width: 359px) {
  .map-people { grid-template-columns: 1fr; }
}
@media (max-width: 767px) {
  .map-people { gap: calc(20px * 0.92); }
  .map-people .trainer-card__body { padding: calc(9px * 0.92) calc(10px * 0.92) calc(11px * 0.92); }
  .map-people .trainer-card__footer { padding-top: calc(7px * 0.92); }
}
@media (max-width: 400px) {
  .map-people { gap: 14px; }
  .map-people .trainer-card__body { padding: 8px 8px 10px; }
  .map-people .trainer-card__footer { padding-top: 6px; }
}
@media (min-width: 720px) {
  .map-people { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (min-width: 960px) {
  .map-stage { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .map-stage__map { position: sticky; top: 12px; }
}
`;
