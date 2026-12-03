import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { catalogSportById, citySportPageIsOpen } from "@/lib/catalog/catalog-sports";
import { catalogPageHead } from "@/lib/seo/catalog";
import { cityCatalogBySlug } from "@/lib/catalog/city-pages";
import { canonicalCategoryPath } from "@/lib/catalog/slug-policy";
import { listCatalogTrainersFn } from "@/lib/catalog/catalog-trainers";
import { listCatalogClubs } from "@/lib/clubs/functions";
import { listTrainerPricesFn } from "@/lib/catalog/trainer-price";
import { listTrainerRatingSummariesFn } from "@/lib/catalog/trainer-reviews";
import { CategoryCatalogPage } from "@/routes/categories.$slug";

export const Route = createFileRoute("/city/$slug/$sport/$child")({
  beforeLoad: ({ params }) => {
    const city = cityCatalogBySlug(params.slug);
    if (!city) throw notFound();
    const sport = catalogSportById(`${params.sport}/${params.child}`);
    if (sport && sport.parentSlug === params.sport) {
      if (!sport.id.includes("/")) {
        throw redirect({
          to: "/city/$slug/$sport",
          params: { slug: city.slug, sport: sport.slug },
        });
      }
      return;
    }
    const legacy = canonicalCategoryPath(params.sport, params.child);
    const next = legacy ? catalogSportById(legacy.childSlug ?? legacy.parentSlug) : null;
    if (next) {
      throw redirect({
        to: next.id.includes("/") ? "/city/$slug/$sport/$child" : "/city/$slug/$sport",
        params: next.id.includes("/")
          ? { slug: city.slug, sport: next.parentSlug, child: next.slug }
          : { slug: city.slug, sport: next.id },
      });
    }
    throw notFound();
  },
  head: ({ params, loaderData }) => {
    const city = cityCatalogBySlug(params.slug);
    const sport = catalogSportById(`${params.sport}/${params.child}`);
    if (!city || !sport) return { meta: [{ title: "Город | Я ищу тренера на trenio.by" }] };
    return catalogPageHead(city, sport, !citySportPageIsOpen(loaderData?.trainers, city, sport));
  },
  loader: async () => {
    const [ratings, prices, trainers, clubs] = await Promise.all([
      listTrainerRatingSummariesFn(),
      listTrainerPricesFn(),
      listCatalogTrainersFn(),
      listCatalogClubs(),
    ]);
    return { ratings, prices, trainers, clubs };
  },
  component: CityNestedSportRoute,
});

function CityNestedSportRoute() {
  const { slug, sport: parentSlug, child } = Route.useParams();
  const { ratings, prices, trainers, clubs } = Route.useLoaderData();
  const city = cityCatalogBySlug(slug);
  const sport = catalogSportById(`${parentSlug}/${child}`);
  if (!city || !sport) return null;

  return (
    <CategoryCatalogPage
      key={`${slug}:${sport.id}`}
      ratings={ratings}
      prices={prices}
      trainers={trainers}
      clubs={clubs}
      cityCatalog={city}
      pageSport={sport}
      place={{ cities: [city.name], query: "", source: "none", lookupOnClient: false }}
    />
  );
}
