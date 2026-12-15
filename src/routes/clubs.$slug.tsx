import { createFileRoute, Link, notFound, useRouteContext } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ComponentType, type KeyboardEvent } from "react";

import type { TrainerMapPoint } from "@/components/trainer-address-map-view";
import { ClubContactIcons } from "@/components/club-contact-icons";
import { ProfileDirectButton } from "@/components/messages/card-direct-link";
import { recordClubProfileView } from "@/lib/clubs/pulse-client";
import { MediaViewer } from "@/components/media-viewer";
import { CLUB_REVIEW_CSS, ClubRating, ClubReviewSection } from "@/components/club-reviews";
import { CLUB_TRAINER_CSS, ClubTrainerList } from "@/components/club-trainers";
import { clubCover } from "@/lib/clubs/cover";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { getClubPageFn } from "@/lib/clubs/functions";
import { listClubReviewsFn } from "@/lib/clubs/reviews";
import { listClubCatalogTrainersFn } from "@/lib/clubs/trainer-cards";
import { TrainerBlogTile } from "@/components/blog/blog-public";
import { TrainerSportLink } from "@/components/catalog-trainer-card";
import { getClubPublicBlogFn } from "@/lib/blog/functions";
import { CLUB_STATUS_LABEL, type ClubRecord } from "@/lib/clubs/model";
import { audienceLabels, TRAINER_FORMAT_OPTIONS } from "@/lib/catalog/published-trainers";
import { clubBreadcrumbs, clubPageHead } from "@/lib/seo/pages";

export const Route = createFileRoute("/clubs/$slug")({
  loader: async ({ params }) => {
    const club = await getClubPageFn({ data: { slug: params.slug } });
    if (!club) throw notFound();
    const reviews = await listClubReviewsFn({ data: { slug: params.slug } });
    const trainers = await listClubCatalogTrainersFn({ data: { slug: params.slug } });
    const blog = await getClubPublicBlogFn({ data: { slug: params.slug } });
    return { club, reviews, trainers, blog };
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
.club-hero { position: relative; margin: 0; min-width: 0; }
.club-gallery { position: relative; overflow: hidden; aspect-ratio: 21/9; border-radius: var(--card-radius); background: linear-gradient(135deg, rgba(var(--primary-rgb), 0.12), rgba(var(--dark-rgb), 0.08)); }
.club-gallery__open { position: absolute; inset: 0; display: block; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; background: transparent; cursor: zoom-in; }
.club-gallery img { width: 100%; height: 100%; object-fit: cover; display: block; animation: club-photo 280ms ease; }
.club-gallery__open img { transition: transform 0.45s ease; }
.club-gallery__open:hover img { transform: scale(1.03); }
.club-gallery__nav { z-index: 2; }
.club-gallery__nav { position: absolute; top: 50%; width: 44px; height: 44px; margin-top: -22px; padding: 0; border: 0; background: transparent; color: color-mix(in srgb, var(--primary) 46%, white); cursor: pointer; display: grid; place-items: center; }
.club-gallery__nav svg { width: 28px; height: 28px; stroke: currentColor; stroke-width: var(--icon-stroke); fill: none; stroke-linecap: round; stroke-linejoin: round; }
.club-gallery__nav:hover, .club-gallery__nav:focus-visible { color: var(--primary); }
.club-gallery__nav--prev { left: 4px; } .club-gallery__nav--next { right: 4px; }
.club-sheet { position: relative; z-index: 2; display: grid; grid-template-columns: auto minmax(0,1fr) auto; gap: 12px 16px; align-items: center; margin: -28px 20px 0; padding: 16px 18px; border: 1px solid rgba(var(--dark-rgb),0.06); border-radius: var(--card-radius); background: var(--white); box-shadow: 0 4px 18px rgba(var(--dark-rgb), 0.12); }
.club-sheet:not(:has(.club-place)):not(:has(.club-meta)) { align-items: center; }
.club-sheet > div { min-width: 0; }
.club-logo { display: grid; place-items: center; width: 68px; height: 68px; overflow: hidden; border-radius: var(--radius-tile); background: var(--dark); color: var(--white); font-size: 21px; font-weight: var(--fw-heading); }
.club-logo img { width: 100%; height: 100%; object-fit: cover; }
.club-sheet h1 { margin: 0; color: var(--dark); font-size: var(--fs-page); line-height: 1.15; letter-spacing: var(--tracking-heading); overflow-wrap: anywhere; }
.club-sheet__headline { margin: 4px 0 0; color: var(--muted); font-size: 15px; font-weight: var(--fw-ui); line-height: 1.35; }
.club-sheet:not(:has(.club-place)):not(:has(.club-meta)) h1 { margin: 0; }
.club-place { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; min-width: 0; }
.club-location { flex: 1 1 12rem; margin: 0; color: var(--muted); font-size: 14px; line-height: 1.35; min-width: 0; overflow-wrap: anywhere; }
.club-place .trainer-contacts { flex: 1 1 auto; max-width: 100%; min-width: 0; margin-left: 0; justify-content: flex-end; flex-wrap: wrap; }
.club-place .trainer-contacts__link { margin-block: -12px; }
.club-meta { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; min-width: 0; margin: 0; }
.club-sheet .club-rating { margin: 0; max-width: 100%; }
.club-sheet-sports { display: contents; }
.club-sheet-rule { width: 1px; height: 14px; background: var(--line); }
.club-sheet-sport { color: var(--text); font-size: 14px; font-weight: var(--fw-ui); line-height: 1.35; text-decoration: none; white-space: nowrap; }
.club-sheet-sport:hover, .club-sheet-sport:focus-visible { color: var(--primary); }
.club-hours { margin: 0; min-width: 0; color: var(--muted); font-size: 14px; line-height: 1.35; overflow-wrap: anywhere; }
.club-preview { grid-column: 1 / -1; width: fit-content; padding: 6px 10px; border-radius: 999px; background: var(--light-bg); color: var(--primary); font-size: 12px; font-weight: var(--fw-title); }
.club-thumbs { position: relative; width: 100%; min-width: 0; margin-top: 14px; }
.club-thumbs__nav { position: absolute; top: 50%; z-index: 2; width: 44px; height: 44px; margin-top: -22px; padding: 0; border: 0; border-radius: 50%; background: var(--white); color: var(--text); cursor: pointer; display: grid; place-items: center; box-shadow: 0 4px 14px rgba(var(--dark-rgb), 0.08); }
.club-thumbs__nav--prev { left: 0; } .club-thumbs__nav--next { right: 0; }
.club-thumbs__nav svg { width: 18px; height: 18px; stroke: currentColor; stroke-width: var(--icon-stroke); fill: none; stroke-linecap: round; stroke-linejoin: round; }
.club-thumbs__nav:hover, .club-thumbs__nav:focus-visible { box-shadow: 0 8px 20px rgba(var(--dark-rgb), 0.1); }
.club-thumbs__nav:disabled { display: none; }
.club-thumbs__track { display: flex; flex-wrap: nowrap; gap: 8px; width: 100%; min-width: 0; overflow-x: auto; overflow-y: hidden; scroll-snap-type: x proximity; scrollbar-width: none; -webkit-overflow-scrolling: touch; touch-action: pan-x pan-y; overscroll-behavior-x: contain; }
.club-thumbs__track::-webkit-scrollbar { display: none; }
.club-thumbs__track button { flex: 0 0 68px; width: 68px; height: 68px; padding: 0; overflow: hidden; border: 2px solid transparent; border-radius: var(--radius-tile); background: var(--line); cursor: pointer; scroll-snap-align: start; transition: transform 0.18s ease, border-color 0.18s ease; }
.club-thumbs__track button:hover { border-color: rgba(var(--primary-rgb), 0.45); }
.club-thumbs__track button:active { transform: scale(0.97); }
.club-thumbs__track button.is-active { border-color: var(--primary); }
.club-thumbs__track img { width: 100%; height: 100%; object-fit: cover; display: block; user-select: none; -webkit-user-drag: none; }
.club-layout { display: grid; grid-template-columns: minmax(0,1fr) var(--layout-sidebar-w); gap: 32px; align-items: start; }
.club-main { display: grid; gap: 18px; min-width: 0; }
.club-panel, .club-contact { padding: 22px; border: 1px solid rgba(var(--dark-rgb),0.06); border-radius: var(--card-radius); background: var(--white); box-shadow: 0 12px 36px rgba(var(--dark-rgb),0.05); }
.club-panel h2, .club-contact h2 { margin: 0 0 14px; color: var(--dark); font-size: 18px; }
.club-story { display: grid; gap: 16px; }
.club-story__tabs { display: flex; flex-wrap: wrap; gap: 4px; max-width: 100%; }
.club-story__tabs button { flex: 0 0 auto; min-height: 44px; padding: 0 14px; border: 0; border-radius: 999px; background: transparent; color: var(--text); font: inherit; font-size: 15px; font-weight: var(--fw-title); cursor: pointer; }
.club-story__tabs button[aria-selected="true"] { background: rgba(var(--primary-rgb), 0.12); color: var(--primary); }
.club-story__tabs button:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.club-panel p { margin: 0; line-height: 1.65; white-space: pre-wrap; }
.club-panel { min-width: 0; }
.club-pass-tabs { display: flex; flex-wrap: wrap; gap: 4px; margin: 0 0 8px; }
.club-pass-tabs button { flex: 0 0 auto; min-height: 44px; padding: 0 14px; border: 0; border-radius: 999px; background: transparent; color: var(--text); font: inherit; font-size: 15px; font-weight: var(--fw-title); cursor: pointer; transition: background 0.18s ease, color 0.18s ease; }
.club-pass-tabs button[aria-selected="true"] { background: rgba(var(--primary-rgb), 0.12); color: var(--primary); }
.club-pass-tabs button:hover { color: var(--primary); }
.club-pass-tabs button:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.club-passes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 0; padding: 0; list-style: none; }
.club-passes-rest { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.55s cubic-bezier(0.16, 1, 0.3, 1); }
.club-passes-rest.is-open { grid-template-rows: 1fr; }
.club-passes-rest > .club-passes { min-height: 0; overflow: hidden; }
.club-passes-rest.is-open > .club-passes { padding-top: 12px; }
.club-passes li { margin: 0; min-width: 0; }
.club-pass { position: relative; display: grid; align-content: start; gap: 6px; width: 100%; min-height: 148px; margin: 0; padding: 16px; border: 1px solid rgba(var(--dark-rgb), 0.08); border-radius: var(--radius-control); background: var(--white); color: inherit; font: inherit; text-align: left; cursor: pointer; transition: background 0.22s ease, border-color 0.22s ease, color 0.22s ease; }
.club-pass:hover, .club-pass:focus-visible { background: var(--primary); border-color: transparent; color: #fff; }
.club-pass:focus-visible { outline: 2px solid var(--primary-dark); outline-offset: 2px; }
.club-passes .club-pass-price { display: flex; align-items: baseline; gap: 8px; margin: 0; white-space: normal; }
.club-passes b { color: var(--primary); font-size: 22px; font-weight: var(--fw-title); line-height: 1.1; transition: color 0.22s ease; }
.club-passes s { color: var(--muted); font-size: 14px; transition: color 0.22s ease; }
.club-passes strong { color: var(--dark); font-size: 14px; font-weight: var(--fw-title); line-height: 1.3; transition: color 0.22s ease; }
.club-passes span, .club-passes small { color: var(--muted); font-size: 13px; line-height: 1.35; transition: color 0.22s ease; }
.club-passes small { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.club-pass:hover b, .club-pass:focus-visible b, .club-pass:hover strong, .club-pass:focus-visible strong { color: #fff; }
.club-pass:hover s, .club-pass:focus-visible s, .club-pass:hover span, .club-pass:focus-visible span, .club-pass:hover small, .club-pass:focus-visible small { color: rgba(255, 255, 255, 0.82); }
.club-passes .club-pass__book { position: absolute; left: 12px; right: 12px; bottom: 12px; z-index: 1; display: flex; align-items: center; justify-content: center; width: auto; min-height: 44px; margin: 0; padding: 0 16px; border-radius: 999px; background: #fff; color: var(--primary); font-size: 15px; font-weight: var(--fw-title); line-height: 1; text-align: center; opacity: 0; pointer-events: none; transform: translateY(6px); transition: opacity 0.2s ease, transform 0.2s ease, background 0.18s ease, color 0.18s ease; }
.club-pass:hover .club-pass__book, .club-pass:focus-visible .club-pass__book { color: var(--primary); background: #fff; opacity: 1; transform: none; }
.club-passes-rest.is-open .club-passes li { animation: club-pass-in 0.48s cubic-bezier(0.16, 1, 0.3, 1) both; }
.club-passes-more { display: flex; width: max-content; align-items: center; justify-content: center; min-height: 44px; margin: 14px auto 0; padding: 0 18px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 15px; font-weight: var(--fw-title); cursor: pointer; transition: background 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease, max-height 0.35s ease, margin 0.35s ease, padding 0.35s ease, opacity 0.25s ease; }
.club-passes-more:hover, .club-passes-more:focus-visible { background: var(--primary-dark); color: #fff; box-shadow: 0 10px 22px rgba(var(--primary-rgb), 0.28); transform: translateY(-1px); }
.club-passes-more:active { transform: translateY(0) scale(0.98); }
.club-passes-more.is-done { max-height: 0; min-height: 0; margin-top: 0; padding-top: 0; padding-bottom: 0; border-width: 0; opacity: 0; overflow: hidden; pointer-events: none; }
@keyframes club-pass-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
.club-side { display: grid; gap: 18px; align-content: start; position: sticky; top: 96px; }
.club-promo { display: block; width: 100%; margin: 0; padding: 0; overflow: hidden; border: 1px solid rgba(var(--dark-rgb),0.06); border-radius: var(--card-radius); background: var(--white); box-shadow: 0 12px 36px rgba(var(--dark-rgb),0.05); color: var(--dark); font: inherit; text-align: left; cursor: pointer; transition: transform 0.18s ease, box-shadow 0.18s ease; }
.club-promo:hover { transform: translateY(-2px); }
.club-promo:active { transform: scale(0.98); }
.club-promo:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.club-promo img { width: 100%; height: 148px; object-fit: cover; display: block; background: var(--light-bg); }
.club-promo h2 { margin: 0; padding: 16px 18px; color: var(--dark); font-size: 18px; font-weight: var(--fw-title); line-height: 1.3; }
.club-promo-layer { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 24px; background: rgba(var(--dark-rgb), 0.45); }
.club-promo-card { width: min(420px, 100%); max-height: min(640px, calc(100vh - 48px)); overflow: auto; border: 0; border-radius: var(--card-radius); background: var(--white); box-shadow: 0 18px 48px rgba(var(--dark-rgb), 0.18); }
.club-promo-card img { width: 100%; height: 220px; object-fit: cover; display: block; background: var(--light-bg); }
.club-promo-card div { display: grid; gap: 10px; padding: 18px 18px 20px; }
.club-promo-card h2 { margin: 0; color: var(--dark); font-size: 20px; }
.club-promo-card p, .club-promo-card small { margin: 0; color: var(--text); font-size: 15px; line-height: 1.5; }
.club-promo-card small { color: var(--muted); font-size: 13px; }
.club-promo-card button { min-height: 44px; padding: 0 18px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 15px; font-weight: var(--fw-title); cursor: pointer; }
.club-facts { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 12px; margin: 0; }
.club-facts div { padding: 14px; border-radius: var(--radius-control); background: var(--neutral-bg); }
.club-facts dt { margin-bottom: 5px; color: var(--muted); font-size: 12px; }
.club-facts dd { margin: 0; color: var(--dark); font-weight: var(--fw-title); }
.club-contact { position: static; }
.club-book, .club-contact .profile-message-cta { width: auto; min-height: 44px; margin: 0; padding: 0 18px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 15px; font-weight: var(--fw-title); line-height: 1; text-decoration: none; cursor: pointer; transition: background 0.18s ease, transform 0.18s ease; }
.club-book { justify-self: end; }
.club-book:hover, .club-book:focus-visible, .club-contact .profile-message-cta:hover, .club-contact .profile-message-cta:focus-visible { background: var(--primary-dark); transform: translateY(-1px); }
.club-book:active, .club-contact .profile-message-cta:active { transform: translateY(0) scale(0.98); }
.club-contact { scroll-margin-top: 96px; }
.club-contact .profile-message-cta { width: 100%; margin-top: 4px; }
.club-contact .profile-message-cta.is-quiet, .club-contact .profile-message-cta.is-quiet:hover, .club-contact .profile-message-cta.is-quiet:focus-visible { background: #e6e8ee; color: var(--muted); cursor: pointer; transform: none; }
.club-book svg, .club-contact .profile-message-cta svg { width: 18px; height: 18px; flex: 0 0 auto; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.club-contact .trainer-contacts { display: flex; flex-wrap: wrap; margin-left: 0; }
.club-contact .trainer-contacts__link { transition: transform 0.18s ease, background 0.18s ease; }
.club-contact .trainer-contacts__link:hover { transform: translateY(-2px); background: var(--light-bg); }
.club-contact .trainer-contacts__link:active { transform: translateY(0) scale(0.96); }
.club-contact__row { margin: 0 0 16px; }
.club-contact__row p { margin: 0 0 4px; color: var(--muted); font-size: 13px; line-height: 1.5; }
.club-contact__row strong { display: block; color: var(--dark); font-size: 15px; font-weight: var(--fw-title); line-height: 1.4; white-space: pre-line; }
.club-address { display: block; margin: 0; padding: 0; border: 0; background: none; color: var(--primary); font: inherit; font-size: 15px; font-weight: var(--fw-title); line-height: 1.4; text-align: left; cursor: pointer; }
.club-address:hover, .club-address:focus-visible { color: var(--primary-dark); }
.club-map-layer { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 24px; background: rgba(var(--dark-rgb), 0.45); }
.club-map-card { position: relative; display: grid; gap: 14px; width: min(640px, 100%); padding: 16px; border-radius: var(--card-radius); background: var(--white); box-shadow: 0 18px 48px rgba(var(--dark-rgb), 0.18); }
.club-map-card h2 { margin: 0; padding-right: 40px; color: var(--dark); font-size: 18px; }
.club-map-card__close { position: absolute; top: 8px; right: 8px; z-index: 2; width: 44px; height: 44px; min-width: 44px; padding: 0; border: 0; border-radius: 999px; background: var(--white); color: var(--dark); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.club-map-card__close svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.club-map-card__close:hover { color: var(--primary); }
.club-map-card__canvas { position: relative; height: 320px; overflow: hidden; border-radius: var(--radius-control); background: var(--neutral-bg); }
.club-map-card__canvas .trainer-address__map { width: 100%; height: 100%; }
.club-map-card__canvas iframe { width: 100%; height: 100%; border: 0; }
.club-map-card__wait { display: grid; place-items: center; height: 100%; margin: 0; color: var(--muted); font-size: 14px; }
.club-map-card > button:not(.club-map-card__close) { justify-self: start; min-height: 44px; padding: 0 18px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 15px; font-weight: var(--fw-title); cursor: pointer; }
.club-contact__row a { color: var(--primary); font-size: 13px; }
${CLUB_REVIEW_CSS}
${CLUB_TRAINER_CSS}
@keyframes club-photo { from { opacity: 0.45; } to { opacity: 1; } }
@media (max-width: 1100px) { .club-layout { grid-template-columns: 1fr; } .club-side { position: static; } }
@media (prefers-reduced-motion: reduce) {
  .club-gallery img, .club-gallery__open img, .club-gallery__nav, .club-thumbs__nav, .club-thumbs__track button, .club-contact .trainer-contacts__link, .club-promo { transition: none; animation: none; }
  .club-gallery__open:hover img, .club-gallery__nav:hover, .club-gallery__nav:active, .club-thumbs__nav:hover, .club-thumbs__nav:active, .club-thumbs__track button:hover, .club-contact .trainer-contacts__link:hover, .club-contact .trainer-contacts__link:active, .club-contact .profile-message-cta:hover, .club-book:hover, .club-book:active, .club-promo:hover, .club-promo:active, .club-pass, .club-pass:hover, .club-pass:active, .club-passes-more, .club-passes-more:hover, .club-passes-rest { transition: none; animation: none; transform: none; }
}
@media (max-width: 640px) { .club-gallery { aspect-ratio: 16/11; } .club-sheet { grid-template-columns: auto minmax(0, 1fr); margin: 12px 0 0; padding: 18px 16px; } .club-sheet h1 { overflow-wrap: normal; } .club-sheet .club-book { grid-column: 1 / -1; justify-self: start; } .club-logo { width: 56px; height: 56px; } .club-facts { grid-template-columns: 1fr; } .club-panel, .club-contact { padding: 18px 16px; } .club-promo h2 { padding: 14px 16px; } .club-passes { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 360px) { .club-passes { grid-template-columns: 1fr; } }
`;

const PASS_PREVIEW = 8;
const PASS_TIMING_ORDER = ["Разовое", "8 визитов", "1 месяц", "3 месяца", "6 месяцев", "12 месяцев"];

function passKind(title: string) {
  return title.split("—")[0]?.trim() || "Другое";
}

function passTiming(title: string) {
  const text = title.toLowerCase();
  if (text.includes("12 месяц")) return "12 месяцев";
  if (text.includes("6 месяц")) return "6 месяцев";
  if (text.includes("3 месяц")) return "3 месяца";
  if (text.includes("1 месяц")) return "1 месяц";
  if (text.includes("разов")) return "Разовое";
  if (text.includes("8 занят") || text.includes("8 посещ")) return "8 визитов";
  return "Другое";
}

function bookClubPass() {
  const target = document.getElementById("club-book");
  if (!target) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

function ClubPassTile({
  item,
  delay,
}: {
  item: ClubRecord["passes"][number];
  delay?: string;
}) {
  const previous = item.note.match(/Было (\d+) BYN/)?.[1] ?? "";
  const note = item.note.replace(/\s*Было \d+ BYN\.?/, "");
  return (
    <li style={delay ? { animationDelay: delay } : undefined}>
      <button
        type="button"
        className="club-pass"
        aria-label={`${item.title}, забронировать`}
        onClick={bookClubPass}
      >
        <p className="club-pass-price">
          {item.price ? <b>{item.price} BYN</b> : null}
          {previous ? <s>{previous} BYN</s> : null}
        </p>
        <strong>{item.title}</strong>
        {item.period ? <span>{item.period}</span> : null}
        {note ? <small>{note}</small> : null}
        <span className="club-pass__book">забронировать</span>
      </button>
    </li>
  );
}

function ClubPasses({ passes }: { passes: ClubRecord["passes"] }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("");
  const [timing, setTiming] = useState("");
  const kinds = [...new Set(passes.map((item) => passKind(item.title)))];
  const forKind = kind ? passes.filter((item) => passKind(item.title) === kind) : passes;
  const timings = PASS_TIMING_ORDER.filter((label) =>
    forKind.some((item) => passTiming(item.title) === label),
  );
  const extra = forKind.some((item) => !PASS_TIMING_ORDER.includes(passTiming(item.title)));
  const timingTabs = extra ? [...timings, "Другое"] : timings;
  const chosenTiming = timingTabs.includes(timing) ? timing : "";
  const shown = forKind.filter((item) => !chosenTiming || passTiming(item.title) === chosenTiming);
  const first = shown.slice(0, PASS_PREVIEW);
  const rest = shown.slice(PASS_PREVIEW);
  function chooseKind(next: string) {
    setKind(next);
    setOpen(false);
  }
  function chooseTiming(next: string) {
    setTiming(next);
    setOpen(false);
  }
  return (
    <section className="club-panel">
      <h2>Абонементы и цены</h2>
      <div className="club-pass-tabs" role="tablist" aria-label="Тип абонемента">
        <button type="button" role="tab" aria-selected={kind === ""} onClick={() => chooseKind("")}>
          Все
        </button>
        {kinds.map((label) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={kind === label}
            onClick={() => chooseKind(label)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="club-pass-tabs" role="tablist" aria-label="Срок">
        <button type="button" role="tab" aria-selected={chosenTiming === ""} onClick={() => chooseTiming("")}>
          Все сроки
        </button>
        {timingTabs.map((label) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={chosenTiming === label}
            onClick={() => chooseTiming(label)}
          >
            {label}
          </button>
        ))}
      </div>
      <ul className="club-passes">
        {first.map((item) => (
          <ClubPassTile key={item.id} item={item} />
        ))}
      </ul>
      {rest.length > 0 ? (
        <div className={open ? "club-passes-rest is-open" : "club-passes-rest"}>
          <ul className="club-passes" inert={open ? undefined : true}>
            {rest.map((item, index) => (
              <ClubPassTile key={item.id} item={item} delay={`${Math.min(index, 10) * 45}ms`} />
            ))}
          </ul>
        </div>
      ) : null}
      {rest.length > 0 ? (
        <button
          type="button"
          className={open ? "club-passes-more is-done" : "club-passes-more"}
          disabled={open}
          onClick={() => setOpen(true)}
        >
          Показать ещё
        </button>
      ) : null}
    </section>
  );
}

function ClubPage() {
  const { club, reviews, trainers, blog } = Route.useLoaderData();
  const { user } = useRouteContext({ from: "__root__" });
  const photos =
    club.photos.length > 0 ? club.photos : [{ path: clubCover(club), caption: "" }];
  const [photoIndex, setPhotoIndex] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const [promoId, setPromoId] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const promo = club.promotions.find((item) => item.id === promoId) ?? null;
  const thumbsRef = useRef<HTMLDivElement>(null);
  const [thumbEnds, setThumbEnds] = useState({ overflow: false, start: true, end: true });
  const thumbMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? ("auto" as const)
      : ("smooth" as const);
  function readThumbEnds() {
    const track = thumbsRef.current;
    if (!track) return;
    const overflow = track.scrollWidth > track.clientWidth + 2;
    setThumbEnds({
      overflow,
      start: track.scrollLeft <= 2,
      end: track.scrollLeft + track.clientWidth >= track.scrollWidth - 2,
    });
  }
  function scrollThumbs(direction: -1 | 1) {
    const track = thumbsRef.current;
    if (!track) return;
    const step = Math.max(76, track.clientWidth - 68);
    track.scrollBy({ left: direction * step, behavior: thumbMotion() });
  }
  useEffect(() => {
    if (club.status !== "published") return;
    recordClubProfileView(club.slug);
  }, [club.slug, club.status]);
  useEffect(() => {
    if (!promo) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPromoId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [promo]);
  useEffect(() => {
    if (!mapOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMapOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [mapOpen]);
  useEffect(() => {
    const track = thumbsRef.current;
    if (!track) return;
    readThumbEnds();
    track.addEventListener("scroll", readThumbEnds, { passive: true });
    const observer = new ResizeObserver(readThumbEnds);
    observer.observe(track);
    return () => {
      track.removeEventListener("scroll", readThumbEnds);
      observer.disconnect();
    };
  }, [photos.length]);
  useEffect(() => {
    const track = thumbsRef.current;
    const thumb = track?.children[photoIndex] as HTMLElement | undefined;
    if (!track || !thumb) return;
    const start = thumb.offsetLeft;
    const end = start + thumb.offsetWidth;
    const visibleStart = track.scrollLeft;
    const visibleEnd = visibleStart + track.clientWidth;
    if (start >= visibleStart && end <= visibleEnd) return;
    const left = start - (track.clientWidth - thumb.offsetWidth) / 2;
    track.scrollTo({ left: Math.max(0, left), behavior: thumbMotion() });
  }, [photoIndex]);
  const hasRating = reviews.summary.reviewCount > 0;
  const storyTabs = [
    ...(club.about ? [{ id: "about" as const, label: "О клубе" }] : []),
    { id: "place" as const, label: "Что здесь проходит" },
  ];
  const [story, setStory] = useState(storyTabs[0].id);
  function moveStory(event: KeyboardEvent<HTMLDivElement>) {
    const index = storyTabs.findIndex((tab) => tab.id === story);
    let next = index;
    if (event.key === "ArrowRight") next = Math.min(storyTabs.length - 1, index + 1);
    else if (event.key === "ArrowLeft") next = Math.max(0, index - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = storyTabs.length - 1;
    else return;
    event.preventDefault();
    const tab = storyTabs[next];
    setStory(tab.id);
    document.getElementById(`club-story-${tab.id}`)?.focus();
  }
  const facts = [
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

        <article className="club-layout">
          <div className="club-main">
          <header className="club-hero">
            <div className="club-gallery">
              <button
                type="button"
                className="club-gallery__open"
                aria-label={`Открыть фото ${photoIndex + 1}`}
                onClick={() => setViewer(photoIndex)}
              >
                <img key={photoIndex} src={photos[photoIndex].path} alt="" />
              </button>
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
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M14 6l-6 6 6 6" />
                    </svg>
                  </button>
                  <button
                    className="club-gallery__nav club-gallery__nav--next"
                    type="button"
                    aria-label="Следующее фото"
                    onClick={() => setPhotoIndex((index) => (index + 1) % photos.length)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M10 6l6 6-6 6" />
                    </svg>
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
                {club.headline ? <p className="club-sheet__headline">{club.headline}</p> : null}
              </div>
              <button
                type="button"
                className="club-book"
                onClick={() => {
                  const target = document.getElementById("club-book");
                  if (!target) return;
                  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                  target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="16" rx="2" />
                  <path d="M3 10h18" />
                  <path d="M8 3v4M16 3v4" />
                </svg>
                Записаться
              </button>
              {hasRating || club.sports.length > 0 ? (
                <div className="club-meta">
                  {hasRating ? <ClubRating summary={reviews.summary} /> : null}
                  {hasRating && club.sports.length > 0 ? <span className="club-sheet-rule" aria-hidden="true" /> : null}
                  {club.sports.length > 0 ? (
                    <span className="club-sheet-sports">
                      {club.sports.map((sport) => (
                        <TrainerSportLink
                          key={`${sport.parentSlug}-${sport.slug}`}
                          citySlug={club.citySlug}
                          sport={sport}
                          className="club-sheet-sport"
                        />
                      ))}
                    </span>
                  ) : null}
                </div>
              ) : null}
              {club.status !== "published" ? (
                <span className="club-preview">Предпросмотр: {CLUB_STATUS_LABEL[club.status]}</span>
              ) : null}
            </div>
            {photos.length > 1 ? (
              <div className="club-thumbs">
                {thumbEnds.overflow ? (
                  <button
                    type="button"
                    className="club-thumbs__nav club-thumbs__nav--prev"
                    aria-label="Предыдущие фото"
                    disabled={thumbEnds.start}
                    onClick={() => scrollThumbs(-1)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M14 6l-6 6 6 6" />
                    </svg>
                  </button>
                ) : null}
                <div className="club-thumbs__track" ref={thumbsRef} aria-label="Выбор фото">
                  {photos.map((photo, index) => (
                    <button
                      key={`${photo.path}-${index}`}
                      type="button"
                      className={index === photoIndex ? "is-active" : undefined}
                      aria-label={`Фото ${index + 1}`}
                      onClick={() => setPhotoIndex(index)}
                    >
                      <img src={photo.path} alt="" />
                    </button>
                  ))}
                </div>
                {thumbEnds.overflow ? (
                  <button
                    type="button"
                    className="club-thumbs__nav club-thumbs__nav--next"
                    aria-label="Следующие фото"
                    disabled={thumbEnds.end}
                    onClick={() => scrollThumbs(1)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M10 6l6 6-6 6" />
                    </svg>
                  </button>
                ) : null}
              </div>
            ) : null}
          </header>
          <MediaViewer
            slides={photos.map((photo, index) => ({
              key: `${photo.path}-${index}`,
              src: photo.path,
              caption: photo.caption,
            }))}
            start={viewer}
            onClose={() => setViewer(null)}
            label="Фото"
            prevLabel="Предыдущее фото"
            nextLabel="Следующее фото"
          />
              <section className="club-panel club-story">
                <div className="club-story__tabs" role="tablist" aria-label="О клубе" onKeyDown={moveStory}>
                  {storyTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      id={`club-story-${tab.id}`}
                      aria-selected={story === tab.id}
                      aria-controls="club-story-panel"
                      tabIndex={story === tab.id ? 0 : -1}
                      onClick={() => setStory(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <div role="tabpanel" id="club-story-panel" aria-labelledby={`club-story-${story}`}>
                  {story === "place" ? (
                    <dl className="club-facts">
                      {facts.map((fact) => (
                        <div key={fact.label}>
                          <dt>{fact.label}</dt>
                          <dd>{fact.value}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                  {story === "about" ? <p>{club.about}</p> : null}
                </div>
              </section>

              {club.passes.length > 0 ? <ClubPasses passes={club.passes} /> : null}
              <ClubTrainerList name={club.name} trainers={trainers} />
              {blog ? <TrainerBlogTile nick={blog.nick} posts={blog.posts} /> : null}
              <ClubReviewSection slug={club.slug} state={reviews} signedIn={Boolean(user)} />
          </div>
            <aside className="club-side">
              <div className="club-contact" id="club-book" aria-label="Контакты и запись">
              <h2>Как записаться</h2>
              {club.city || club.address || club.onlineOnly ? (
                <div className="club-contact__row">
                  <p>Адрес</p>
                  {club.onlineOnly || !club.address ? (
                    <strong>
                      {club.onlineOnly
                        ? [club.city, "Онлайн"].filter(Boolean).join(", ")
                        : [club.city, club.district, club.address].filter(Boolean).join(", ")}
                    </strong>
                  ) : (
                    <button
                      type="button"
                      className="club-address"
                      aria-haspopup="dialog"
                      onClick={() => setMapOpen(true)}
                    >
                      {[club.city, club.district, club.address].filter(Boolean).join(", ")}
                    </button>
                  )}
                </div>
              ) : null}
              {club.hours ? (
                <div className="club-contact__row">
                  <p>Время работы</p>
                  <strong>{club.hours}</strong>
                </div>
              ) : null}
              <ClubContactIcons contacts={club.contacts} clubName={club.name} slug={club.slug} />
              <ProfileDirectButton
                slug={club.slug}
                label="Написать"
                track="club"
                locked={club.trusted === false}
                keepForOwner
              />
              </div>
              {club.promotions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="club-promo"
                  onClick={() => setPromoId(item.id)}
                >
                  {item.image ? <img src={item.image} alt="" /> : null}
                  <h2>{item.title}</h2>
                </button>
              ))}
            </aside>
        </article>
      </main>
      <SiteFooter />
      {mapOpen ? (
        <ClubMapDialog
          label={[club.city, club.district, club.address].filter(Boolean).join(", ")}
          lat={club.addressLat}
          lng={club.addressLng}
          onClose={() => setMapOpen(false)}
        />
      ) : null}
      {promo ? (
        <div className="club-promo-layer" onClick={() => setPromoId(null)}>
          <div
            className="club-promo-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="club-promo-title"
            onClick={(event) => event.stopPropagation()}
          >
            {promo.image ? <img src={promo.image} alt="" /> : null}
            <div>
              <h2 id="club-promo-title">{promo.title}</h2>
              {promo.text ? <p>{promo.text}</p> : null}
              {promo.until ? <small>до {promo.until.split("-").reverse().join(".")}</small> : null}
              <button type="button" autoFocus onClick={() => setPromoId(null)}>
                Закрыть
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ClubMapDialog({
  label,
  lat,
  lng,
  onClose,
}: {
  label: string;
  lat: number | null;
  lng: number | null;
  onClose: () => void;
}) {
  const [View, setView] = useState<ComponentType<{
    points: TrainerMapPoint[];
    activeLat: number;
    activeLng: number;
    onUnavailable?: () => void;
  }> | null>(null);
  const [failed, setFailed] = useState(lat == null || lng == null);
  useEffect(() => {
    if (lat == null || lng == null) return;
    let cancelled = false;
    void import("@/components/trainer-address-map-view")
      .then((mod) => {
        if (!cancelled) setView(() => mod.TrainerAddressMapView);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [lat, lng]);
  const query = encodeURIComponent(label);
  return (
    <div className="club-map-layer" onClick={onClose}>
      <div
        className="club-map-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="club-map-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="club-map-title">{label}</h2>
        <button type="button" className="club-map-card__close" aria-label="Закрыть" autoFocus onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <div className="club-map-card__canvas">
          {lat != null && lng != null && View && !failed ? (
            <View
              points={[{ lat, lng, label }]}
              activeLat={lat}
              activeLng={lng}
              onUnavailable={() => setFailed(true)}
            />
          ) : failed ? (
            <iframe title="Яндекс Карты" src={`https://yandex.by/map-widget/v1/?text=${query}&z=16`} />
          ) : (
            <p className="club-map-card__wait">Загрузка карты</p>
          )}
        </div>
        <button type="button" onClick={onClose}>
          Закрыть
        </button>
      </div>
    </div>
  );
}
