import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";

import { ClubContactIcons } from "@/components/club-contact-icons";
import { clubCover } from "@/lib/clubs/cover";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { getClubPageFn } from "@/lib/clubs/functions";
import { CLUB_STATUS_LABEL, CLUB_TYPE_LABEL } from "@/lib/clubs/model";
import { audienceLabels, TRAINER_FORMAT_OPTIONS } from "@/lib/catalog/published-trainers";
import { clubBreadcrumbs, clubPageHead } from "@/lib/seo/pages";

export const Route = createFileRoute("/clubs/$slug")({
  loader: async ({ params }) => {
    const club = await getClubPageFn({ data: { slug: params.slug } });
    if (!club) throw notFound();
    return { club };
  },
  head: ({ loaderData }) => {
    const club = loaderData?.club;
    return clubPageHead(
      club
        ? {
            slug: club.slug,
            name: club.name,
            city: { slug: club.citySlug, label: club.city },
            address: club.address,
            index: club.status === "published",
          }
        : null,
    );
  },
  component: ClubPage,
});

const CSS = `
.trenio-club-root { min-height: 100vh; background: var(--neutral-bg); color: var(--text); }
.club-shell { max-width: var(--layout-max); margin: 0 auto; padding: var(--layout-section-y) var(--layout-gutter) clamp(64px, 9vw, 96px); }
.club-crumbs { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 20px; padding: 0; list-style: none; color: var(--muted); font-size: 13px; }
.club-crumbs a { color: var(--muted); text-decoration: none; }
.club-crumbs li + li::before { content: "/"; margin-right: 8px; }
.club-hero { position: relative; margin-bottom: 24px; }
.club-gallery { position: relative; overflow: hidden; aspect-ratio: 21/9; border-radius: var(--card-radius); background: linear-gradient(135deg, rgba(var(--primary-rgb), 0.12), rgba(var(--dark-rgb), 0.08)); }
.club-gallery img { width: 100%; height: 100%; object-fit: cover; display: block; }
.club-gallery__type { position: absolute; top: 14px; left: 14px; padding: 6px 12px; border-radius: 999px; background: rgba(255,255,255,0.94); color: var(--primary); font-size: 12px; font-weight: var(--fw-title); }
.club-gallery__nav { position: absolute; top: 50%; width: 44px; height: 44px; border: 0; border-radius: 50%; background: rgba(255,255,255,0.94); color: var(--dark); cursor: pointer; font-size: 24px; }
.club-gallery__nav--prev { left: 12px; } .club-gallery__nav--next { right: 12px; }
.club-sheet { position: relative; z-index: 2; display: grid; grid-template-columns: auto minmax(0,1fr); gap: 16px 20px; align-items: center; margin: -28px 20px 0; padding: 20px 22px; border: 1px solid rgba(var(--dark-rgb),0.06); border-radius: var(--card-radius); background: var(--white); box-shadow: 0 16px 48px rgba(var(--dark-rgb),0.08); }
.club-logo { display: grid; place-items: center; width: 68px; height: 68px; overflow: hidden; border-radius: var(--radius-tile); background: var(--dark); color: var(--white); font-size: 21px; font-weight: var(--fw-heading); }
.club-logo img { width: 100%; height: 100%; object-fit: cover; }
.club-sheet h1 { margin: 0 0 8px; color: var(--dark); font-size: var(--fs-page); line-height: 1.15; letter-spacing: var(--tracking-heading); }
.club-location { margin: 0; color: var(--muted); font-size: 14px; }
.club-preview { grid-column: 1 / -1; width: fit-content; padding: 6px 10px; border-radius: 999px; background: var(--light-bg); color: var(--primary); font-size: 12px; font-weight: var(--fw-title); }
.club-thumbs { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.club-thumbs button { width: 68px; height: 68px; padding: 0; overflow: hidden; border: 2px solid transparent; border-radius: var(--radius-tile); background: var(--line); cursor: pointer; }
.club-thumbs button.is-active { border-color: var(--primary); }
.club-thumbs img { width: 100%; height: 100%; object-fit: cover; }
.club-layout { display: grid; grid-template-columns: minmax(0,1fr) var(--layout-sidebar-w); gap: 32px; align-items: start; }
.club-main { display: grid; gap: 18px; min-width: 0; }
.club-panel, .club-contact { padding: 22px; border: 1px solid rgba(var(--dark-rgb),0.06); border-radius: var(--card-radius); background: var(--white); box-shadow: 0 12px 36px rgba(var(--dark-rgb),0.05); }
.club-panel h2, .club-contact h2 { margin: 0 0 14px; color: var(--dark); font-size: 18px; }
.club-panel p { margin: 0; line-height: 1.65; white-space: pre-wrap; }
.club-tags { display: flex; flex-wrap: wrap; gap: 7px; }
.club-tags span { padding: 7px 11px; border-radius: 999px; background: var(--light-bg); color: var(--primary); font-size: 12px; font-weight: var(--fw-title); }
.club-facts { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 12px; margin: 0; }
.club-facts div { padding: 14px; border-radius: var(--radius-control); background: var(--neutral-bg); }
.club-facts dt { margin-bottom: 5px; color: var(--muted); font-size: 12px; }
.club-facts dd { margin: 0; color: var(--dark); font-weight: var(--fw-title); }
.club-contact { position: sticky; top: 96px; }
.club-contact__row { margin: 0 0 16px; }
.club-contact__row p { margin: 0 0 4px; color: var(--muted); font-size: 13px; line-height: 1.5; }
.club-contact__row a { color: var(--primary); font-size: 13px; }
.club-note { color: var(--muted); font-size: 13px; line-height: 1.5; }
@media (max-width: 1100px) { .club-layout { grid-template-columns: 1fr; } .club-contact { position: static; } }
@media (max-width: 640px) { .club-gallery { aspect-ratio: 16/11; } .club-sheet { margin: 12px 0 0; padding: 18px 16px; } .club-logo { width: 56px; height: 56px; } .club-facts { grid-template-columns: 1fr; } .club-panel, .club-contact { padding: 18px 16px; } }
`;

function ClubPage() {
  const { club } = Route.useLoaderData();
  const photos = club.photos.length > 0 ? club.photos : [clubCover(club)];
  const [photoIndex, setPhotoIndex] = useState(0);
  const mapQuery = encodeURIComponent([club.city, club.address].filter(Boolean).join(", "));
  const facts = [
    {
      label: "Направления",
      value: club.sports.map((sport) => sport.label).join(", ") || "Уточняйте у клуба",
    },
    {
      label: "Для кого",
      value:
        club.audiences.length > 0
          ? audienceLabels({ audiences: club.audiences }).join(", ")
          : "Уточняйте у клуба",
    },
    {
      label: "Формат",
      value:
        club.formats.length > 0
          ? club.formats
              .map((format) => TRAINER_FORMAT_OPTIONS.find((item) => item.id === format)?.label)
              .filter(Boolean)
              .join(", ")
          : "Уточняйте у клуба",
    },
    {
      label: club.priceLabel || "Стоимость",
      value: club.priceFrom != null ? `от ${club.priceFrom} BYN` : "договорная",
    },
  ];

  return (
    <div className="trenio-club-root">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <SiteHeader />
      <main className="club-shell">
        <nav aria-label="Хлебные крошки">
          <ol className="club-crumbs">
            {clubBreadcrumbs({
              slug: club.slug,
              name: club.name,
              city: { slug: club.citySlug, label: club.city },
              address: club.address,
            }).map((crumb, index, crumbs) => {
              const current = index === crumbs.length - 1;
              return (
                <li
                  key={crumb.path}
                  className={current ? "is-current" : undefined}
                  aria-current={current ? "page" : undefined}
                >
                  {current ? (
                    crumb.name
                  ) : index === 0 ? (
                    <Link to="/">{crumb.name}</Link>
                  ) : (
                    <Link
                      to="/clubs"
                      search={{ sport: "", location: "", audience: "adult", format: "all" }}
                    >
                      {crumb.name}
                    </Link>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>

        <article>
          <header className="club-hero">
            <div className="club-gallery">
              <img src={photos[photoIndex]} alt={`${club.name} — фото ${photoIndex + 1}`} />
              <span className="club-gallery__type">{CLUB_TYPE_LABEL[club.type]}</span>
              {photos.length > 1 ? (
                <>
                  <button
                    className="club-gallery__nav club-gallery__nav--prev"
                    type="button"
                    aria-label="Предыдущее фото"
                    onClick={() =>
                      setPhotoIndex((index) => (index - 1 + photos.length) % photos.length)
                    }
                  >
                    ‹
                  </button>
                  <button
                    className="club-gallery__nav club-gallery__nav--next"
                    type="button"
                    aria-label="Следующее фото"
                    onClick={() => setPhotoIndex((index) => (index + 1) % photos.length)}
                  >
                    ›
                  </button>
                </>
              ) : null}
            </div>
            <div className="club-sheet">
              <span className="club-logo">
                {club.logoPath ? (
                  <img src={club.logoPath} alt="" />
                ) : (
                  club.name.slice(0, 1).toLocaleUpperCase("ru")
                )}
              </span>
              <div>
                <h1>{club.name}</h1>
                <p className="club-location">
                  {club.onlineOnly
                    ? "Онлайн"
                    : [club.city, club.district, club.address].filter(Boolean).join(", ")}
                </p>
              </div>
              {club.status !== "published" ? (
                <span className="club-preview">Предпросмотр: {CLUB_STATUS_LABEL[club.status]}</span>
              ) : null}
            </div>
            {photos.length > 1 ? (
              <div className="club-thumbs" aria-label="Выбор фото">
                {photos.map((photo, index) => (
                  <button
                    key={photo}
                    type="button"
                    className={index === photoIndex ? "is-active" : undefined}
                    aria-label={`Фото ${index + 1}`}
                    onClick={() => setPhotoIndex(index)}
                  >
                    <img src={photo} alt="" />
                  </button>
                ))}
              </div>
            ) : null}
          </header>

          <div className="club-layout">
            <div className="club-main">
              <section className="club-panel">
                <h2>Что здесь проходит</h2>
                <dl className="club-facts">
                  {facts.map((fact) => (
                    <div key={fact.label}>
                      <dt>{fact.label}</dt>
                      <dd>{fact.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
              {club.about ? (
                <section className="club-panel">
                  <h2>О клубе</h2>
                  <p>{club.about}</p>
                </section>
              ) : null}
              {club.amenities.length > 0 ? (
                <section className="club-panel">
                  <h2>Инфраструктура</h2>
                  <div className="club-tags">
                    {club.amenities.map((amenity) => (
                      <span key={amenity}>{amenity}</span>
                    ))}
                  </div>
                </section>
              ) : null}
              {club.hours ? (
                <section className="club-panel">
                  <h2>Режим работы</h2>
                  <p>{club.hours}</p>
                </section>
              ) : null}
            </div>
            <aside className="club-contact" aria-label="Контакты и запись">
              <h2>Как записаться</h2>
              {!club.onlineOnly && club.address ? (
                <div className="club-contact__row">
                  <p>{[club.city, club.address].filter(Boolean).join(", ")}</p>
                  <a
                    href={`https://yandex.by/maps/?text=${mapQuery}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Маршрут в Яндекс Картах
                  </a>
                </div>
              ) : null}
              <ClubContactIcons contacts={club.contacts} clubName={club.name} />
              <p className="club-note">
                Стоимость и места в группе уточняйте у клуба. Trenio.by — каталог, а не система
                бронирования.
              </p>
            </aside>
          </div>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
