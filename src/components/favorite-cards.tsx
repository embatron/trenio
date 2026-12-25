import { useEffect, useState } from "react";

import { CatalogTrainerCard } from "@/components/catalog-trainer-card";
import { ClubCatalogCard } from "@/components/club-catalog-card";
import { FavoriteCardSkeletons, TrainerCardSkeleton } from "@/components/shimmer-photo";
import { FavoriteButton } from "@/components/favorite-button";
import { TablePager, useTablePage } from "@/components/table-pager";
import { listRecentViewedTrainersFn } from "@/lib/catalog/catalog-trainers";
import { favoriteTrainerFacesFn, type FavoriteTrainerFace } from "@/lib/catalog/favorites";
import { getPublishedTrainer, type PublishedTrainer } from "@/lib/catalog/published-trainers";
import { listPublicClubsBySlugsFn, listRecentViewedClubsFn } from "@/lib/clubs/functions";
import type { ClubRecord } from "@/lib/clubs/model";
import { ratingFor, type TrainerRatingSnapshot } from "@/lib/catalog/trainer-popularity";
import { priceForCard, type TrainerPriceMap } from "@/lib/catalog/trainer-price";
type FavoriteCard = {
  type: "trainer" | "club";
  slug: string;
  name: string;
  firstName: string;
  lastName: string;
  photo: string;
  line: string;
  desc: string;
  city: string;
  district?: string;
  tags?: string[];
  sports?: Array<{ slug: string; parentSlug: string; label: string }>;
  citySlug?: string;
  experience?: number;
  price?: number | null;
  rating: string;
  reviews: number;
  missing: boolean;
  trusted?: boolean;
};

function toCard(
  key: string,
  ratings: Record<string, TrainerRatingSnapshot>,
  prices: TrainerPriceMap,
  faces: Record<string, FavoriteTrainerFace>,
  facesReady: boolean,
  clubs: Record<string, ClubRecord>,
  clubsReady: boolean,
): FavoriteCard {
  const splitAt = key.indexOf(":");
  const type = key.slice(0, splitAt) === "club" ? "club" : "trainer";
  const slug = key.slice(splitAt + 1);
  if (type === "trainer") {
    const trainer = getPublishedTrainer(slug);
    const face = faces[slug];
    const rating = ratingFor(slug, ratings);
    if (!trainer && !face) {
      return {
        type,
        slug,
        name: slug,
        firstName: slug,
        lastName: "",
        photo: "",
        line: facesReady ? "Тренер снят с каталога" : "Загрузка…",
        desc: "",
        city: "",
        rating: "0",
        reviews: 0,
        missing: true,
      };
    }
    if (face && !trainer) {
      return {
        type,
        slug,
        name: face.name,
        firstName: face.firstName,
        lastName: face.lastName,
        trusted: face.trusted,
        photo: face.photo,
        line: face.line,
        desc: face.desc,
        city: face.city,
        district: face.district,
        tags: face.tags,
        sports: face.sports,
        citySlug: face.citySlug,
        experience: face.experience,
        price: priceForCard(face.slug, face.price ?? 0, prices),
        rating: rating.rating,
        reviews: rating.reviews,
        missing: false,
      };
    }
    if (!trainer)
      return {
        type,
        slug,
        name: slug,
        firstName: slug,
        lastName: "",
        photo: "",
        line: "Тренер снят с каталога",
        desc: "",
        city: "",
        rating: "0",
        reviews: 0,
        missing: true,
      };
    return {
      type,
      slug,
      name: trainer.name,
      firstName: trainer.firstName,
      lastName: trainer.lastName,
      trusted: trainer.trusted === true,
      photo: trainer.photo,
      line: trainer.sports.map((sport) => sport.label).join(", "),
      desc: trainer.bio,
      city: trainer.city.label,
      district: trainer.district,
      tags: trainer.sports.map((sport) => sport.label),
      sports: trainer.sports,
      citySlug: trainer.city.slug,
      experience: trainer.experience,
      price: priceForCard(trainer.slug, trainer.priceFrom ?? 0, prices),
      rating: rating.rating,
      reviews: rating.reviews,
      missing: false,
    };
  }
  const club = clubs[slug];
  return {
    type,
    slug,
    name: club?.name ?? slug,
    firstName: slug,
    lastName: "",
    photo: club?.photos[0] ?? "",
    line: club ? "Клуб" : clubsReady ? "Клуб снят с каталога" : "Загрузка…",
    desc: "",
    city: club?.city ?? "",
    rating: "0",
    reviews: 0,
    missing: !club,
  };
}

export function FavoriteCards({
  keys,
  ratings,
  prices = {},
}: {
  keys: string[];
  ratings: Record<string, TrainerRatingSnapshot>;
  prices?: TrainerPriceMap;
}) {
  const wanted = keys
    .map((key) => {
      const splitAt = key.indexOf(":");
      return { type: key.slice(0, splitAt), slug: key.slice(splitAt + 1) };
    })
    .filter((item) => item.type === "trainer" && !getPublishedTrainer(item.slug))
    .map((item) => item.slug);
  const wantedKey = wanted.join("|");
  const wantedClubs = keys.filter((key) => key.startsWith("club:")).map((key) => key.slice(5));
  const wantedClubKey = wantedClubs.join("|");
  const [faces, setFaces] = useState<Record<string, FavoriteTrainerFace>>({});
  const [facesReady, setFacesReady] = useState(wanted.length === 0);
  const [clubs, setClubs] = useState<Record<string, ClubRecord>>({});
  const [clubsReady, setClubsReady] = useState(wantedClubs.length === 0);

  useEffect(() => {
    if (!wantedKey) {
      setFaces({});
      setFacesReady(true);
      return;
    }
    let cancelled = false;
    setFacesReady(false);
    void favoriteTrainerFacesFn({ data: { slugs: wantedKey.split("|") } })
      .then((rows) => {
        if (cancelled) return;
        setFaces(Object.fromEntries(rows.map((row) => [row.slug, row])));
        setFacesReady(true);
      })
      .catch(() => {
        if (!cancelled) setFacesReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [wantedKey]);

  useEffect(() => {
    if (!wantedClubKey) {
      setClubs({});
      setClubsReady(true);
      return;
    }
    let cancelled = false;
    setClubsReady(false);
    void listPublicClubsBySlugsFn({ data: { slugs: wantedClubKey.split("|") } })
      .then((rows) => {
        if (cancelled) return;
        setClubs(Object.fromEntries(rows.map((row) => [row.slug, row])));
        setClubsReady(true);
      })
      .catch(() => {
        if (!cancelled) setClubsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [wantedClubKey]);

  const cards = keys.map((key) =>
    toCard(key, ratings, prices, faces, facesReady, clubs, clubsReady),
  );
  const pager = useTablePage(cards);
  const pageCards = pager.rows;
  const trainers = pageCards.filter((card) => card.type === "trainer" && !card.missing);
  const clubCards = pageCards.filter((card) => card.type === "club" && !card.missing);
  const waiting = pageCards.filter((card) => card.type === "trainer" && card.missing && !facesReady);
  const rest = pageCards.filter((card) => card.missing && !(card.type === "trainer" && !facesReady));

  if (cards.length === 0) return <EmptyFavorites ratings={ratings} prices={prices} />;

  return (
    <article className="cabinet-card">
      <h2>Избранное</h2>
      {trainers.length > 0 || waiting.length > 0 ? (
        <div className="favorites-grid">
          {waiting.map((card) => <TrainerCardSkeleton key={`${card.type}:${card.slug}`} />)}
          {trainers.map((card) => (
            <CatalogTrainerCard
              key={`${card.type}:${card.slug}`}
              countImpression={false}
              trainer={{
                slug: card.slug,
                name: card.name,
                firstName: card.firstName,
                lastName: card.lastName,
                trusted: card.trusted === true,
                photo: card.photo,
                tags: card.tags ?? [],
                sports: card.sports,
                citySlug: card.citySlug,
                desc: card.desc,
                rating: card.rating,
                reviews: card.reviews,
                city: card.city,
                district: card.district,
                experience: card.experience,
                price: card.price,
              }}
            />
          ))}
        </div>
      ) : null}
      {clubCards.length > 0 ? (
        <div className="clubs-grid">
          {clubCards.map((card) => (
            <ClubCatalogCard key={`${card.type}:${card.slug}`} club={clubs[card.slug]} />
          ))}
        </div>
      ) : null}
      {rest.length > 0 ? (
        <ul className="favorites-missing">
          {rest.map((card) => (
            <li key={`${card.type}:${card.slug}`}>
              <div>
                <strong>{card.name}</strong>
                <span>{card.line}</span>
              </div>
              <FavoriteButton
                target={{ type: card.type, slug: card.slug }}
                className="trainer-card__save favorites-missing__save"
              />
            </li>
          ))}
        </ul>
      ) : null}
      <TablePager
        page={pager.page}
        pages={pager.pages}
        total={pager.total}
        from={pager.from}
        to={pager.to}
        onPage={pager.setPage}
      />
      <style>{`
        .cabinet-card .favorites-missing { margin: 0 18px 16px; }
        .cabinet-card .clubs-grid { margin-bottom: 24px; }
        .favorites-missing { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
        .favorites-missing li { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; padding: 14px 16px; border: 1px solid var(--line); border-radius: var(--card-radius); background: var(--white); }
        .favorites-missing strong { display: block; color: var(--dark); }
        .favorites-missing span { color: var(--muted); font-size: 13px; }
        .favorites-missing__save { position: static; width: 44px; height: 44px; }
      `}</style>
    </article>
  );
}

function EmptyFavorites({
  ratings,
  prices,
}: {
  ratings: Record<string, TrainerRatingSnapshot>;
  prices: TrainerPriceMap;
}) {
  const [trainers, setTrainers] = useState<PublishedTrainer[] | null>(null);
  const [clubs, setClubs] = useState<ClubRecord[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      listRecentViewedTrainersFn({ data: { account: true } }),
      listRecentViewedClubsFn(),
    ])
      .then(([recentTrainers, recentClubs]) => {
        if (cancelled) return;
        setTrainers(recentTrainers);
        setClubs(recentClubs);
      })
      .catch(() => {
        if (cancelled) return;
        setTrainers([]);
        setClubs([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const ready = trainers !== null && clubs !== null;
  const trainerCards = trainers ?? [];
  const clubCards = clubs ?? [];

  return (
    <article className="cabinet-card">
      <h2>Избранное</h2>
      <p className="cabinet-empty">Список избранного пуст.</p>
      {!ready || trainerCards.length > 0 || clubCards.length > 0 ? (
        <section className="favorites-recent" aria-labelledby="recent-favorites">
          <h3 id="recent-favorites">Вы недавно смотрели</h3>
          {!ready ? <FavoriteCardSkeletons /> : null}
          {ready && trainerCards.length > 0 ? (
            <div className="favorites-grid">
              {trainerCards.map((trainer) => {
                const rating = ratingFor(trainer.slug, ratings);
                return (
                  <CatalogTrainerCard
                    key={trainer.slug}
                    countImpression={false}
                    trainer={{
                      slug: trainer.slug,
                      name: trainer.name,
                      firstName: trainer.firstName,
                      lastName: trainer.lastName,
                      trusted: trainer.trusted === true,
                      photo: trainer.photo,
                      tags: trainer.sports.map((sport) => sport.label),
                      sports: trainer.sports,
                      citySlug: trainer.city.slug,
                      desc: trainer.bio,
                      rating: rating.rating,
                      reviews: rating.reviews,
                      city: trainer.city.label,
                      district: trainer.district,
                      experience: trainer.experience,
                      price: priceForCard(trainer.slug, trainer.priceFrom ?? 0, prices),
                    }}
                  />
                );
              })}
            </div>
          ) : null}
          {ready && clubCards.length > 0 ? (
            <div className="clubs-grid">
              {clubCards.map((club) => (
                <ClubCatalogCard key={club.slug} club={club} />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
      <style>{`
        .favorites-recent { display: grid; gap: 12px; padding: 16px 18px 18px; }
        .favorites-recent h3 { margin: 0; color: var(--dark); font-size: 16px; font-weight: var(--fw-title); }
        .favorites-recent .favorites-grid,
        .favorites-recent .clubs-grid { margin: 0; }
      `}</style>
    </article>
  );
}
