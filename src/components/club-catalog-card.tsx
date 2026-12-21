import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { ClubSeal } from "@/components/club-seal";
import { ClubLikeButton } from "@/components/club-like-button";
import { FavoriteButton } from "@/components/favorite-button";
import { CLUB_TYPE_LABEL, type ClubRecord } from "@/lib/clubs/model";
import { clubCover, clubLogoSrc } from "@/lib/clubs/cover";
import { noteClubCardImpression } from "@/lib/clubs/pulse-client";

const CSS = `
.club-real-card { position: relative; display: flex; flex-direction: column; overflow: hidden; border: 1px solid rgba(var(--dark-rgb), 0.06); border-radius: var(--card-radius); background: var(--white); color: inherit; text-decoration: none; box-shadow: 0 6px 24px rgba(var(--dark-rgb), 0.04); transition: transform 0.18s ease, box-shadow 0.18s ease; }
.club-real-card:hover { transform: translateY(-3px); box-shadow: 0 16px 38px rgba(var(--dark-rgb), 0.09); }
.club-real-card__hit { position: absolute; inset: 0; z-index: 1; }
.club-real-card__cover { position: relative; aspect-ratio: 16/10; overflow: hidden; background: linear-gradient(135deg, rgba(var(--primary-rgb), 0.13), rgba(var(--dark-rgb), 0.06)); }
.club-real-card__cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.club-real-card__type { position: absolute; top: 12px; left: 12px; padding: 5px 10px; border-radius: 999px; background: rgba(255,255,255,0.94); color: var(--primary); font-size: 12px; font-weight: var(--fw-title); }
.club-real-card__actions { position: absolute; z-index: 2; top: 4px; right: 4px; display: flex; flex-direction: column; }
.club-real-card__logo { position: absolute; bottom: -20px; left: 16px; display: grid; place-items: center; width: 52px; height: 52px; overflow: visible; border: 3px solid var(--white); border-radius: var(--radius-tile); background: var(--dark); color: var(--white); font-size: 16px; font-weight: var(--fw-heading); }
.club-real-card__logo img { width: 100%; height: 100%; object-fit: cover; border-radius: inherit; }
.club-real-card__logo .club-seal { width: 17.6px; height: 17.6px; right: 1px; bottom: 1px; }
.club-real-card__body { display: flex; flex: 1; flex-direction: column; gap: 10px; padding: 28px 16px 16px; }
.club-real-card__name { margin: 0; color: var(--dark); font-size: 18px; line-height: 1.25; font-weight: var(--fw-heading); }
.club-real-card__meta { margin: 0; color: var(--muted); font-size: 13px; }
.club-real-card__tags { display: flex; flex-wrap: wrap; gap: 5px; }
.club-real-card__tags span { padding: 4px 9px; border-radius: 999px; background: rgba(var(--primary-rgb), 0.08); color: var(--primary); font-size: 11px; font-weight: var(--fw-title); }
.club-real-card__foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: auto; padding-top: 12px; border-top: 1px solid rgba(var(--dark-rgb), 0.06); color: var(--muted); font-size: 12px; }
.club-real-card__foot strong { color: var(--dark); font-size: 15px; }
.club-real-card__more { color: var(--primary); font-weight: var(--fw-title); }
@media (max-width: 640px) { .club-real-card__body { padding: 26px 13px 14px; } .club-real-card__name { font-size: 16px; } }
`;

export function ClubCatalogCard({ club, countImpression = false }: { club: ClubRecord; countImpression?: boolean }) {
  const cardRef = useRef<HTMLElement>(null);
  const meta = club.onlineOnly ? "Онлайн" : [club.city, club.district].filter(Boolean).join(" · ");
  useEffect(() => {
    if (!countImpression) return;
    const node = cardRef.current;
    if (node && getComputedStyle(node).display === "none") return;
    noteClubCardImpression(club.slug);
  }, [club.slug, countImpression]);
  return (
    <article className="club-real-card" ref={cardRef}>
      <style>{CSS}</style>
      <Link
        className="club-real-card__hit"
        to="/clubs/$slug"
        params={{ slug: club.slug }}
        aria-label={`${club.name}, ${CLUB_TYPE_LABEL[club.type]}`}
      />
      <div className="club-real-card__cover">
        <img src={clubCover(club)} alt="" loading="lazy" />
        <span className="club-real-card__type">{CLUB_TYPE_LABEL[club.type]}</span>
        <span className="club-real-card__logo">
          <img src={clubLogoSrc(club.logoPath)} alt="" />
          <ClubSeal trusted={club.trusted === true} />
        </span>
        <div className="club-real-card__actions">
          <ClubLikeButton slug={club.slug} className="trainer-card__like" count={club.likeCount ?? 0} />
          <FavoriteButton
            target={{ type: "club", slug: club.slug }}
            className="trainer-card__save"
          />
        </div>
      </div>
      <div className="club-real-card__body">
        <h2 className="club-real-card__name">{club.name}</h2>
        <p className="club-real-card__meta">{meta}</p>
        <div className="club-real-card__tags">
          {club.sports.slice(0, 4).map((sport) => (
            <span key={sport.slug}>{sport.label}</span>
          ))}
        </div>
        <div className="club-real-card__foot">
          <span>
            {club.priceFrom != null ? (
              <>
                от <strong>{club.priceFrom} BYN</strong>
              </>
            ) : (
              "Цена договорная"
            )}
          </span>
          <span className="club-real-card__more">Подробнее →</span>
        </div>
      </div>
    </article>
  );
}
