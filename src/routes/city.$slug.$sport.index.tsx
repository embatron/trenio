import { createFileRoute } from "@tanstack/react-router";
import { catalogSportById, citySportPageIsOpen } from "@/lib/catalog/catalog-sports";
import { catalogPageHead } from "@/lib/seo/catalog";
import { cityCatalogBySlug } from "@/lib/catalog/city-pages";
import { listCatalogTrainersFn } from "@/lib/catalog/catalog-trainers";
import { listCatalogClubs } from "@/lib/clubs/functions";
import { listTrainerPricesFn } from "@/lib/catalog/trainer-price";
import { listTrainerRatingSummariesFn } from "@/lib/catalog/trainer-reviews";
import { CategoryCatalogPage } from "@/routes/categories.$slug";

export const Route = createFileRoute("/city/$slug/$sport/")({
  head: ({ params, loaderData }) => {
    const city = cityCatalogBySlug(params.slug);
    const sport = catalogSportById(params.sport);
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
  component: CitySportRoute,
});

function CitySportRoute() {
  const { slug, sport: sportSlug } = Route.useParams();
  const { ratings, prices, trainers, clubs } = Route.useLoaderData();
  const city = cityCatalogBySlug(slug);
  const sport = catalogSportById(sportSlug);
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
