import { createFileRoute, Link, notFound, redirect, useNavigate, useRouteContext } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";

import { useIsMobile } from "@/hooks/use-mobile";

import { ClubMapDialog } from "@/components/club-map-dialog";
import { ClubContactIcons } from "@/components/club-contact-icons";
import { ClubOwnerClaim } from "@/components/club-owner-claim";
import { CabinetModal } from "@/components/cabinet";
import { ClubLikeButton } from "@/components/club-like-button";
import { FavoriteButton } from "@/components/favorite-button";
import { ShareProfileButton } from "@/components/share-profile";
import { ProfileDirectButton } from "@/components/messages/card-direct-link";
import { ProfileBookButton } from "@/components/messages/book-session";
import { UnconfirmedContactDialog } from "@/components/messages/unconfirmed-contact-dialog";
import { authErrorMessage } from "@/lib/auth/errors";
import { directMessageHref } from "@/lib/auth/roles";
import { newMessageClientId } from "@/lib/messages/attachments";
import { sendMessageFn } from "@/lib/messages/functions";
import { passCardHtml, passPriceParts, type PassCard } from "@/lib/messages/pass-card";
import { recordClubProfileView } from "@/lib/clubs/pulse-client";
import { ClubVideo } from "@/components/club-video";
import { MediaViewer } from "@/components/media-viewer";
import { CLUB_PAGE_MORE_CSS } from "@/components/club-page-more";
import { ClubFold } from "@/components/club-fold";
import { CLUB_REVIEW_CSS, ClubRating, ClubReviewSection } from "@/components/club-reviews";
import { CLUB_TRAINER_CSS, ClubTrainerList } from "@/components/club-trainers";
import { TrainerPageDialog } from "@/components/trainer-page-dialog";
import { ClubSeal } from "@/components/club-seal";
import { clubCover, clubLogoSrc } from "@/lib/clubs/cover";
import { SiteHeader, SiteFooter } from "@/components/site-chrome";
import { getClubPageFn } from "@/lib/clubs/functions";
import { listClubReviewsFn } from "@/lib/clubs/reviews";
import { listClubCatalogTrainersFn } from "@/lib/clubs/trainer-cards";
import { TrainerBlogTile } from "@/components/blog/blog-public";
import { TrainerSportLink, type CatalogTrainerCardData } from "@/components/catalog-trainer-card";
import { UserAvatar } from "@/components/user-avatar";
import { clubProgram, SHORT_DAY, withCoaches } from "@/lib/clubs/schedule";
import { getClubPublicBlogFn } from "@/lib/blog/functions";
import { ReviewHtml } from "@/components/review-html";
import { reviewPlainText } from "@/lib/catalog/review-html";
import { CLUB_STATUS_LABEL, type ClubRecord } from "@/lib/clubs/model";
import { clubBreadcrumbs, clubPageHead } from "@/lib/seo/pages";

export const Route = createFileRoute("/clubs/$slug")({
  validateSearch: (search: Record<string, unknown>): { trainer?: string } => ({
    trainer:
      typeof search.trainer === "string" && /^[a-z0-9._-]{1,30}$/.test(search.trainer)
        ? search.trainer
        : undefined,
  }),
  loader: async ({ params }) => {
    const club = await getClubPageFn({ data: { slug: params.slug } });
    if (!club) throw notFound();
    if (club.slug !== params.slug) throw redirect({ to: "/clubs/$slug", params: { slug: club.slug }, search: true });
    const reviews = await listClubReviewsFn({ data: { slug: params.slug } });
    const trainers = await listClubCatalogTrainersFn({ data: { slug: params.slug } });
    const blog = await getClubPublicBlogFn({ data: { slug: params.slug } });
    return { club, reviews, trainers, blog };
  },
  head: ({ loaderData, match }) => {
    const club = loaderData?.club;
    return clubPageHead(
      club
        ? {
            slug: club.slug,
            name: club.name,
            city: { slug: club.citySlug, label: club.city },
            address: club.address,
            index: club.status === "published" && !match.search.trainer,
          }
        : null,
    );
  },
  component: ClubPage,
});

const CSS = `
.trenio-club-root { min-height: 100vh; background: var(--neutral-bg); color: var(--text); }
.club-shell { max-width: var(--layout-max); margin: 0 auto; padding: var(--layout-section-y) var(--layout-gutter) clamp(64px, 9vw, 96px); }
.club-crumbs { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 var(--layout-gap); padding: 0; list-style: none; color: var(--muted); font-size: 13px; }
.club-crumbs a { color: var(--muted); text-decoration: none; }
.club-crumbs li + li::before { content: "/"; margin-right: 8px; }
.club-hero { position: relative; margin: 0; min-width: 0; }
.club-gallery { position: relative; overflow: hidden; aspect-ratio: 21/9; border-radius: var(--card-radius); background: linear-gradient(135deg, rgba(var(--primary-rgb), 0.12), rgba(var(--dark-rgb), 0.08)); touch-action: pan-y; }
.club-gallery__open { position: absolute; inset: 0; display: block; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; background: transparent; cursor: zoom-in; }
.club-gallery img { width: 100%; height: 100%; object-fit: cover; display: block; animation: club-photo 280ms ease; -webkit-user-drag: none; user-select: none; }
.club-gallery { --media-accent-color: var(--primary); --media-accent-text-color: #fff; }
.club-gallery__video { position: absolute; inset: 0; z-index: 1; }
.club-gallery .media-button { min-width: 44px; min-height: 44px; }
.club-gallery__video .club-video, .club-gallery__video .club-video__skin { width: 100%; height: 100%; }
.club-thumbs__track button { position: relative; }
.club-thumbs__track video { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; }
.club-thumb-play { position: absolute; left: 50%; top: 50%; width: 22px; height: 22px; margin: -11px 0 0 -11px; stroke: #fff; fill: none; stroke-width: var(--icon-stroke); stroke-linejoin: round; stroke-linecap: round; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.45)); }
.club-gallery__open img { transition: transform 0.45s ease; }
.club-gallery__open:hover img { transform: scale(1.03); }
.club-gallery__nav { z-index: 2; }
.club-gallery__nav { position: absolute; top: 50%; width: 44px; height: 44px; margin-top: -22px; padding: 0; border: 0; background: transparent; color: color-mix(in srgb, var(--primary) 46%, white); cursor: pointer; display: grid; place-items: center; }
.club-gallery__nav svg { width: 28px; height: 28px; stroke: currentColor; stroke-width: var(--icon-stroke); fill: none; stroke-linecap: round; stroke-linejoin: round; }
.club-gallery__nav:hover, .club-gallery__nav:focus-visible { color: var(--primary); }
.club-gallery__nav--prev { left: 4px; } .club-gallery__nav--next { right: 4px; }
.club-sheet { position: relative; z-index: 1; display: grid; grid-template-columns: auto minmax(0,1fr); gap: 12px 16px; align-items: center; margin: 0; padding: 0; border: 0; background: none; box-shadow: none; }
.club-sheet:not(:has(.club-place)):not(:has(.club-meta)) { align-items: center; }
.club-sheet > div { min-width: 0; }
.club-logo { position: relative; grid-column: 1; grid-row: 1; display: grid; place-items: center; width: 68px; height: 68px; overflow: visible; border-radius: var(--radius-tile); background: var(--dark); color: var(--white); font-size: 21px; font-weight: var(--fw-heading); }
.club-logo img { width: 100%; height: 100%; object-fit: cover; border-radius: inherit; }
.club-logo .club-seal { width: 26px; height: 26px; right: -6px; bottom: -6px; }
.club-sheet__titles { grid-column: 2; grid-row: 1; align-self: center; display: flex; align-items: flex-start; gap: 4px; min-width: 0; }
.club-sheet__name { min-width: 0; flex: 1; }
.club-sheet h1 { margin: 0; color: var(--dark); font-size: var(--fs-page); line-height: 1.15; letter-spacing: var(--tracking-heading); text-align: left; overflow-wrap: break-word; }
.club-sheet .profile-edit { flex: 0 0 auto; width: 44px; height: 44px; display: grid; place-items: center; border: 0; padding: 0; background: transparent; border-radius: 50%; color: rgba(17, 24, 39, 0.72); font: inherit; text-decoration: none; cursor: pointer; transition: color 0.18s ease, background 0.18s ease; }
.club-sheet .profile-edit:hover { background: rgba(var(--primary-rgb), 0.08); color: var(--primary); }
.club-sheet .profile-edit svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.club-sheet__headline { margin: 4px 0 0; color: var(--muted); font-size: 15px; font-weight: var(--fw-ui); line-height: 1.35; text-align: left; overflow-wrap: break-word; }
.club-about { display: grid; gap: 18px; }
.club-about__text { margin: 0; line-height: 1.65; font-weight: var(--fw-body); max-height: calc(1.65em * 6); overflow: hidden; transition: max-height 0.35s ease; }
.club-about .club-about__text p, .club-about .club-about__text li, .club-about .club-about__text blockquote { font-weight: var(--fw-body); }
.club-about .club-about__text p { margin: 0 0 0.75em; white-space: pre-line; }
.club-about .club-about__text p:last-child { margin-bottom: 0; }
.club-about .club-about__text ul, .club-about .club-about__text ol { margin: 0.2em 0 0.75em; padding-left: 1.3em; }
.club-about .club-about__text li { margin: 0.15em 0; }
.club-about .club-about__text b, .club-about .club-about__text strong { font-weight: 700; }
.club-about .club-about__text i, .club-about .club-about__text em { font-style: italic; }
.club-about .club-about__text h2, .club-about .club-about__text h3 { margin: 0.85em 0 0.35em; color: var(--dark); font-weight: var(--fw-heading); letter-spacing: var(--tracking-heading); line-height: 1.25; }
.club-about .club-about__text h2 { font-size: 22px; }
.club-about .club-about__text h3 { font-size: 18px; }
.club-about .club-about__text h2:first-child, .club-about .club-about__text h3:first-child { margin-top: 0; }
.club-about .club-about__text blockquote { margin: 0.6em 0; padding: 0 0 0 12px; border-left: 3px solid var(--primary); color: var(--text); }
.club-about__copy .club-about__more { margin-top: 18px; }
.club-panel.club-about .club-about__text.is-open { max-height: none; }
.club-sheet__lead { grid-column: 1 / -1; margin: 0; color: var(--text); font-size: 15px; font-weight: var(--fw-ui); line-height: 1.45; }
.club-sheet:not(:has(.club-place)):not(:has(.club-meta)) h1 { margin: 0; }
.club-place { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; min-width: 0; }
.club-location { flex: 1 1 12rem; margin: 0; color: var(--muted); font-size: 14px; line-height: 1.35; min-width: 0; overflow-wrap: anywhere; }
.club-place .trainer-contacts { flex: 1 1 auto; max-width: 100%; min-width: 0; margin-left: 0; justify-content: flex-end; flex-wrap: wrap; }
.club-place .trainer-contacts__link { margin-block: -12px; }
.club-meta { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; min-width: 0; margin: 0; }
.club-sheet .club-rating { margin: 0; max-width: 100%; }
.club-sheet-sports { display: flex; flex: 1 1 100%; flex-wrap: wrap; align-items: center; gap: calc(6px * 0.9); min-width: 0; }
.club-sheet-sport { display: inline-flex; align-items: center; max-width: 100%; padding: 4px 12px; border: 1px solid transparent; border-radius: 999px; background: var(--light-bg); color: var(--dark); font-size: 13px; font-weight: var(--fw-ui); line-height: 1.25; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: background 0.18s ease, border-color 0.18s ease, color 0.18s ease; }
.club-sheet-sport:hover, .club-sheet-sport:focus-visible { background: var(--primary); border-color: var(--primary); color: #fff; }
.club-sheet-sport:focus-visible { outline: 2px solid var(--primary-dark); outline-offset: 2px; }
.club-hours { margin: 0; min-width: 0; color: var(--muted); font-size: 14px; line-height: 1.35; overflow-wrap: anywhere; }
.club-preview { grid-column: 1 / -1; width: fit-content; padding: 6px 10px; border-radius: 999px; background: var(--light-bg); color: var(--primary); font-size: 12px; font-weight: var(--fw-title); }
.club-thumbs { position: relative; width: 100%; min-width: 0; margin-top: 8px; }
.club-thumbs__nav { position: absolute; top: 50%; z-index: 2; width: 44px; height: 44px; margin-top: -22px; padding: 0; border: 0; border-radius: 50%; background: var(--white); color: var(--text); cursor: pointer; display: grid; place-items: center; box-shadow: 0 4px 14px rgba(var(--dark-rgb), 0.08); }
.club-thumbs__nav--prev { left: 0; } .club-thumbs__nav--next { right: 0; }
.club-thumbs__nav svg { width: 18px; height: 18px; stroke: currentColor; stroke-width: var(--icon-stroke); fill: none; stroke-linecap: round; stroke-linejoin: round; }
.club-thumbs__nav:hover, .club-thumbs__nav:focus-visible { box-shadow: 0 8px 20px rgba(var(--dark-rgb), 0.1); }
.club-thumbs__nav:disabled { display: none; }
.club-thumbs__track { display: flex; flex-wrap: nowrap; gap: 8px; width: 100%; min-width: 0; overflow-x: auto; overflow-y: clip; scroll-snap-type: x proximity; scrollbar-width: none; -webkit-overflow-scrolling: touch; touch-action: pan-x pan-y; overscroll-behavior-x: contain; }
.club-thumbs__track::-webkit-scrollbar { display: none; }
.club-thumbs__track button { flex: 0 0 68px; width: 68px; height: 68px; padding: 0; overflow: hidden; border: 2px solid transparent; border-radius: var(--radius-tile); background: var(--line); cursor: pointer; scroll-snap-align: start; transition: transform 0.18s ease, border-color 0.18s ease; }
.club-thumbs__track button:hover { border-color: rgba(var(--primary-rgb), 0.45); }
.club-thumbs__track button:active { transform: scale(0.97); }
.club-thumbs__track button.is-active { border-color: var(--primary); }
.club-thumbs__track img { width: 100%; height: 100%; object-fit: cover; display: block; user-select: none; -webkit-user-drag: none; }
.club-layout { display: grid; grid-template-columns: minmax(0,1fr) var(--layout-sidebar-w); column-gap: var(--layout-gap); row-gap: var(--layout-gap); align-items: start; }
.club-hero { grid-column: 1; grid-row: 1; }
.club-main { grid-column: 1; grid-row: 2; }
.club-side { grid-column: 2; grid-row: 1 / span 2; }
.club-main { display: grid; gap: var(--layout-gap); min-width: 0; }
.club-panel, .club-contact { padding: 22px; border: 1px solid rgba(var(--dark-rgb),0.06); border-radius: var(--card-radius); background: var(--white); box-shadow: 0 12px 36px rgba(var(--dark-rgb),0.05); }
.club-panel h2, .club-contact h2 { margin: 0 0 14px; color: var(--dark); font-size: 18px; }
.club-about__more { display: flex; width: max-content; align-items: center; justify-content: center; min-height: 44px; margin: 0 auto; padding: 0 18px; border: 1px solid var(--primary); border-radius: 999px; background: #fff; color: var(--primary); font: inherit; font-size: 14px; font-weight: var(--fw-title); line-height: 1; cursor: pointer; transition: background 0.18s ease, color 0.18s ease, transform 0.18s ease; }
.club-about__more:hover, .club-about__more:focus-visible { background: #fff1ee; color: var(--primary-dark); }
.club-about__more:active { transform: translateY(0) scale(0.98); }
.club-about__more:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.club-program { display: grid; margin: 0; padding: 0; list-style: none; }
.club-group { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 6px 14px; margin: 0; padding: 12px 10px; border-top: 1px solid var(--line); border-radius: 12px; list-style: none; transition: background 0.22s ease, border-color 0.22s ease, color 0.22s ease; }
.club-group:first-child { border-top: 0; padding-top: 12px; }
.club-group:hover, .club-group:focus-within { background: var(--primary); border-top-color: transparent; color: #fff; }
.club-group:hover + .club-group, .club-group:focus-within + .club-group { border-top-color: transparent; }
.club-group__lead { display: contents; }
.club-group__name { grid-column: 1; grid-row: 1; margin: 0; color: var(--dark); font-size: 15px; font-weight: var(--fw-title); line-height: 1.3; transition: color 0.22s ease; }
.club-group__coach { grid-column: 1; grid-row: 2; display: flex; align-items: center; gap: 8px; margin: 0; min-width: 0; color: var(--text); font-size: 13px; font-weight: var(--fw-body); line-height: 1.3; transition: color 0.22s ease; }
.club-group__coach .user-avatar { flex: 0 0 auto; }
.club-group__coach span { min-width: 0; overflow-wrap: anywhere; }
.club-group:hover .club-group__name, .club-group:focus-within .club-group__name,
.club-group:hover .club-group__coach, .club-group:focus-within .club-group__coach { color: #fff; }
.club-group__days { grid-column: 2; grid-row: 1; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; align-self: center; max-width: 100%; }
.club-group:has(.club-group__coach) .club-group__days { grid-row: 1 / span 2; }
.club-day { box-sizing: border-box; width: 36px; height: 36px; display: grid; place-items: center; border-radius: 50%; background: #f3f4f6; color: #9aa1ab; font-size: 12px; font-weight: var(--fw-title); line-height: 1; transition: background 0.22s ease, color 0.22s ease; }
.club-day.is-on { width: 48px; min-width: 48px; height: 40px; min-height: 40px; padding: 3px 4px; border-radius: 10px; align-content: center; gap: 1px; background: #1f9d55; color: #fff; }
.club-day__time { font-size: 10px; font-weight: var(--fw-body); font-variant-numeric: tabular-nums; letter-spacing: 0; line-height: 1; }
.club-group:hover .club-day, .club-group:focus-within .club-day { background: rgba(255, 255, 255, 0.22); color: #fff; }
.club-group:hover .club-day.is-on, .club-group:focus-within .club-day.is-on { background: #fff; color: var(--primary); }
.club-group-book { grid-column: 3; grid-row: 1; align-self: center; min-height: 44px; padding: 0 12px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 13px; font-weight: var(--fw-title); line-height: 1; white-space: nowrap; cursor: pointer; transition: background 0.22s ease, color 0.22s ease, transform 0.18s ease; }
.club-group:has(.club-group__coach) .club-group-book { grid-row: 1 / span 2; }
.club-group-book:hover, .club-group-book:focus-visible { background: var(--primary-dark); transform: translateY(-1px); }
.club-group-book:active { transform: translateY(0) scale(0.98); }
.club-group:hover .club-group-book, .club-group:focus-within .club-group-book,
.club-group:hover .club-group-book:hover, .club-group:focus-within .club-group-book:hover,
.club-group:hover .club-group-book:focus-visible, .club-group:focus-within .club-group-book:focus-visible { background: #fff; color: var(--primary); transform: none; }
.club-group:hover .club-group-book:hover, .club-group:focus-within .club-group-book:hover,
.club-group:hover .club-group-book:focus-visible, .club-group:focus-within .club-group-book:focus-visible { color: var(--primary-dark); }
.club-group-book.is-quiet, .club-group-book.is-quiet:hover, .club-group-book.is-quiet:focus-visible { background: #e6e8ee; color: var(--muted); transform: none; }
.club-group:hover .club-group-book.is-quiet, .club-group:focus-within .club-group-book.is-quiet,
.club-group:hover .club-group-book.is-quiet:hover, .club-group:focus-within .club-group-book.is-quiet:hover,
.club-group:hover .club-group-book.is-quiet:focus-visible, .club-group:focus-within .club-group-book.is-quiet:focus-visible { background: rgba(255, 255, 255, 0.88); color: var(--muted); transform: none; }
.club-group-book svg { width: 14px; height: 14px; flex: 0 0 auto; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.club-schedule__empty { margin: 0; color: var(--muted); font-size: 15px; line-height: 1.45; white-space: pre-line; }
.club-panel p { margin: 0; line-height: 1.65; white-space: pre-wrap; }
.club-panel { min-width: 0; }
.club-offers { display: grid; gap: 12px; margin: 0; padding: 0; list-style: none; }
.club-offers li { display: grid; gap: 4px; margin: 0; padding: 14px 16px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--white); }
.club-offers strong { color: var(--dark); font-weight: var(--fw-title); }
.club-offers p { margin: 0; color: var(--text); font-size: 15px; line-height: 1.45; white-space: normal; }
.club-faq { display: grid; gap: 14px; margin: 0; }
.club-faq div { display: grid; gap: 4px; }
.club-faq dt { color: var(--dark); font-weight: var(--fw-title); }
.club-faq dd { margin: 0; color: var(--text); font-size: 15px; line-height: 1.5; }
.club-passes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--layout-gap); margin: 0; padding: 0; list-style: none; }
.club-passes-rest { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.55s cubic-bezier(0.16, 1, 0.3, 1); }
.club-passes-rest.is-open { grid-template-rows: 1fr; }
.club-passes-rest > .club-passes { min-height: 0; overflow: hidden; }
.club-passes-rest.is-open > .club-passes { padding-top: var(--layout-gap); }
.club-passes li { margin: 0; min-width: 0; }
.club-pass { display: grid; align-content: start; gap: 6px; width: 100%; margin: 0; padding: 16px; border: 1px solid rgba(var(--dark-rgb), 0.08); border-radius: var(--radius-control); background: var(--white); color: inherit; font: inherit; text-align: left; cursor: pointer; transition: background 0.22s ease, border-color 0.22s ease, color 0.22s ease; }
.club-pass:hover, .club-pass:focus-visible { background: var(--primary); border-color: transparent; color: #fff; }
.club-pass:focus-visible { outline: 2px solid var(--primary-dark); outline-offset: 2px; }
.club-passes .club-pass-price { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 8px; margin: 0; }
.club-passes b { color: var(--primary); font-size: 22px; font-weight: var(--fw-title); line-height: 1.1; transition: color 0.22s ease; }
.club-passes s { position: relative; display: inline-block; color: var(--muted); font-size: 14px; text-decoration: none; transition: color 0.22s ease; }
.club-passes s::after { content: ""; position: absolute; left: 0; right: 0; top: 55%; height: 2px; border-radius: 999px; background: var(--primary); transform: translateY(-50%); }
.club-passes strong { color: var(--dark); font-size: 14px; font-weight: var(--fw-title); line-height: 1.3; transition: color 0.22s ease; }
.club-passes small { color: var(--muted); font-size: 13px; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; transition: color 0.22s ease; }
.club-pass:hover b, .club-pass:focus-visible b, .club-pass:hover strong, .club-pass:focus-visible strong { color: #fff; }
.club-pass:hover s, .club-pass:focus-visible s, .club-pass:hover small, .club-pass:focus-visible small { color: rgba(255, 255, 255, 0.82); }
.club-pass:hover s::after, .club-pass:focus-visible s::after { background: #fff; }
.club-pass.pass-feature { background: var(--primary); border-color: transparent; color: #fff; }
.club-pass.pass-feature b, .club-pass.pass-feature strong { color: #fff; }
.club-pass.pass-feature s, .club-pass.pass-feature small { color: rgba(255, 255, 255, 0.82); }
.club-pass.pass-feature s::after { background: #fff; }
.club-pass.pass-feature:hover, .club-pass.pass-feature:focus-visible { background: var(--white); border-color: rgba(var(--dark-rgb), 0.08); color: inherit; }
.club-pass.pass-feature:hover b, .club-pass.pass-feature:focus-visible b { color: var(--primary); }
.club-pass.pass-feature:hover strong, .club-pass.pass-feature:focus-visible strong { color: var(--dark); }
.club-pass.pass-feature:hover s, .club-pass.pass-feature:focus-visible s, .club-pass.pass-feature:hover small, .club-pass.pass-feature:focus-visible small { color: var(--muted); }
.club-pass.pass-feature:hover s::after, .club-pass.pass-feature:focus-visible s::after { background: var(--primary); }
.club-pass-dialog { position: relative; display: grid; gap: 12px; width: min(440px, calc(100vw - 32px)); margin: auto; padding: 22px 22px 18px; border-radius: var(--card-radius); background: var(--white); color: var(--dark); }
.club-pass-dialog__close { position: absolute; top: 8px; right: 8px; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 999px; background: transparent; color: var(--dark); font-size: 22px; line-height: 1; cursor: pointer; }
.club-pass-dialog__close:hover, .club-pass-dialog__close:focus-visible { color: var(--primary); }
.club-pass-dialog__price { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 10px; margin: 0; }
.club-pass-dialog__price b { color: var(--primary); font-size: 28px; font-weight: var(--fw-title); line-height: 1.1; }
.club-pass-dialog__price s { position: relative; display: inline-block; color: var(--muted); font-size: 16px; text-decoration: none; }
.club-pass-dialog__price s::after { content: ""; position: absolute; left: 0; right: 0; top: 55%; height: 2px; border-radius: 999px; background: var(--primary); transform: translateY(-50%); }
.club-pass-dialog strong { color: var(--dark); font-size: 16px; font-weight: var(--fw-title); line-height: 1.3; }
.club-pass-dialog__text { margin: 0; color: var(--text); font-size: 15px; line-height: 1.5; white-space: pre-line; }
.club-pass-dialog__text s { color: var(--muted); }
.club-pass-dialog__go { min-height: 44px; padding: 0 18px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 15px; font-weight: var(--fw-title); cursor: pointer; }
.club-pass-dialog__go:hover, .club-pass-dialog__go:focus-visible { background: var(--primary-dark); }
.club-pass-dialog__go:disabled { opacity: 0.6; cursor: default; }
.club-pass-dialog__error { margin: 0; color: var(--primary-dark); font-size: 13px; line-height: 1.4; }
.club-pass-dialog.pass-feature { background: var(--primary); color: #fff; transition: background 0.22s ease, color 0.22s ease; }
.club-pass-dialog.pass-feature .club-pass-dialog__price b,
.club-pass-dialog.pass-feature strong,
.club-pass-dialog.pass-feature .club-pass-dialog__text { color: #fff; }
.club-pass-dialog.pass-feature .club-pass-dialog__price s,
.club-pass-dialog.pass-feature .club-pass-dialog__text s { color: rgba(255, 255, 255, 0.82); }
.club-pass-dialog.pass-feature .club-pass-dialog__price s::after { background: #fff; }
.club-pass-dialog.pass-feature .club-pass-dialog__close { color: #fff; }
.club-pass-dialog.pass-feature .club-pass-dialog__go,
.club-pass-dialog.pass-feature .club-pass-dialog__go:hover,
.club-pass-dialog.pass-feature .club-pass-dialog__go:focus-visible { background: #fff; color: var(--primary); }
.club-pass-dialog.pass-feature:hover { background: var(--white); color: var(--dark); }
.club-pass-dialog.pass-feature:hover .club-pass-dialog__price b { color: var(--primary); }
.club-pass-dialog.pass-feature:hover strong { color: var(--dark); }
.club-pass-dialog.pass-feature:hover .club-pass-dialog__text { color: var(--text); }
.club-pass-dialog.pass-feature:hover .club-pass-dialog__price s,
.club-pass-dialog.pass-feature:hover .club-pass-dialog__text s { color: var(--muted); }
.club-pass-dialog.pass-feature:hover .club-pass-dialog__price s::after { background: var(--primary); }
.club-pass-dialog.pass-feature:hover .club-pass-dialog__close { color: var(--dark); }
.club-pass-dialog.pass-feature:hover .club-pass-dialog__close:hover,
.club-pass-dialog.pass-feature:hover .club-pass-dialog__close:focus-visible { color: var(--primary); }
.club-pass-dialog.pass-feature:hover .club-pass-dialog__go { background: var(--primary); color: #fff; }
.club-pass-dialog.pass-feature:hover .club-pass-dialog__go:hover,
.club-pass-dialog.pass-feature:hover .club-pass-dialog__go:focus-visible { background: var(--primary-dark); color: #fff; }
.club-passes-rest.is-open .club-passes li { animation: club-pass-in 0.48s cubic-bezier(0.16, 1, 0.3, 1) both; }
.club-passes-more { display: flex; width: max-content; align-items: center; justify-content: center; min-height: 44px; margin: 14px auto 0; padding: 0 18px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 15px; font-weight: var(--fw-title); cursor: pointer; transition: background 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease, max-height 0.35s ease, margin 0.35s ease, padding 0.35s ease, opacity 0.25s ease; }
.club-passes-more:hover, .club-passes-more:focus-visible { background: var(--primary-dark); color: #fff; box-shadow: 0 10px 22px rgba(var(--primary-rgb), 0.28); transform: translateY(-1px); }
.club-passes-more:active { transform: translateY(0) scale(0.98); }
.club-passes-more.is-done { max-height: 0; min-height: 0; margin-top: 0; padding-top: 0; padding-bottom: 0; border-width: 0; opacity: 0; overflow: hidden; pointer-events: none; }
@keyframes club-pass-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
.club-side { display: grid; align-content: start; align-self: stretch; }
.club-side__stick { position: sticky; top: calc(var(--header-h, var(--header-clearance)) + 10px); z-index: 2; display: grid; gap: var(--layout-gap); align-content: start; }
.club-side__book { display: grid; gap: 12px; min-width: 0; }
.club-owner-claim { display: grid; gap: 2px; margin: 0; color: var(--text); font-size: 13px; line-height: 1.45; }
.club-owner-claim button {
  position: relative; display: inline; margin: 0; padding: 0; border: 0; background: none;
  color: var(--primary); font: inherit; font-weight: var(--fw-title); line-height: inherit;
  text-decoration: underline; text-underline-offset: 2px; cursor: pointer;
}
.club-owner-claim button::before { content: ""; position: absolute; inset: -12px -6px; }
.club-owner-claim button:hover, .club-owner-claim button:focus-visible { color: var(--primary-dark); }
.club-owner-claim button:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.club-fold__head { min-width: 0; }
.club-fold__head--split { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.club-fold__title { min-width: 0; }
.club-fold__toggle { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; margin: 0; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.club-fold__chevron { display: none; width: 20px; height: 20px; flex: 0 0 auto; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.club-fold__body { min-width: 0; }
.club-fold__inner { min-width: 0; }
@media (min-width: 768px) { .club-fold__toggle { pointer-events: none; } }
@media (max-width: 767px) {
  .club-fold__toggle { min-height: 44px; }
  .club-fold__chevron { display: block; transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1); }
  .club-fold.is-open .club-fold__chevron { transform: rotate(180deg); }
  .club-panel.club-fold > .club-fold__head .club-fold__title { margin: 0; }
  .club-fold__body { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.45s cubic-bezier(0.22, 1, 0.36, 1); }
  .club-fold.is-open .club-fold__body { grid-template-rows: 1fr; }
  .club-fold__inner { min-height: 0; overflow: hidden; }
  .club-fold.is-open .club-fold__inner { padding-top: 14px; }
  .club-reviews.club-fold { gap: 0; }
  .club-reviews.club-fold > .review-form { margin-top: var(--layout-gap); }
  .club-reviews.club-fold.is-open > .club-fold__body { margin-top: var(--layout-gap); }
  .club-reviews.club-fold.is-open .club-fold__inner { padding-top: 0; }
  .club-reviews .club-page-rest__inner { padding-top: 0; }
  .club-fold .club-passes-more, .club-fold .club-page-more { display: none; }
  .club-fold .club-passes-rest, .club-fold .club-page-rest { grid-template-rows: 1fr; }
  .club-fold .club-passes-rest > .club-passes { overflow: visible; padding-top: var(--layout-gap); }
  .club-fold .club-page-rest__inner { overflow: visible; padding-top: var(--layout-gap); }
  .club-group:hover, .club-group:focus-within { background: transparent; color: inherit; border-top-color: var(--line); }
  .club-group:first-child:hover, .club-group:first-child:focus-within { border-top-color: transparent; }
  .club-group:hover + .club-group, .club-group:focus-within + .club-group { border-top-color: var(--line); }
  .club-group:hover .club-group__name, .club-group:focus-within .club-group__name { color: var(--dark); }
  .club-group:hover .club-group__coach, .club-group:focus-within .club-group__coach { color: var(--text); }
  .club-group:hover .club-day, .club-group:focus-within .club-day { background: #f3f4f6; color: #9aa1ab; }
  .club-group:hover .club-day.is-on, .club-group:focus-within .club-day.is-on { background: #1f9d55; color: #fff; }
  .club-group:hover .club-group-book, .club-group:focus-within .club-group-book,
  .club-group:hover .club-group-book:hover, .club-group:focus-within .club-group-book:hover,
  .club-group:hover .club-group-book:focus-visible, .club-group:focus-within .club-group-book:focus-visible { background: var(--primary); color: #fff; }
  .club-group:hover .club-group-book.is-quiet, .club-group:focus-within .club-group-book.is-quiet,
  .club-group:hover .club-group-book.is-quiet:hover, .club-group:focus-within .club-group-book.is-quiet:hover,
  .club-group:hover .club-group-book.is-quiet:focus-visible, .club-group:focus-within .club-group-book.is-quiet:focus-visible { background: #e6e8ee; color: var(--muted); }
  .club-passes small, .club-group__coach { font-size: 14px; line-height: 1.4; }
}
.club-jump { display: flex; flex-wrap: wrap; align-content: start; gap: calc(6px * 0.9); min-width: 0; margin: 0; padding: 0; }
.club-jump a { display: inline-flex; align-items: center; padding: 4px 12px; border: 1px solid transparent; border-radius: 999px; background: var(--light-bg); color: var(--dark); font-size: 13px; font-weight: var(--fw-ui); line-height: 1.25; text-decoration: none; transition: background-color 0.15s ease, color 0.15s ease; }
.club-jump a:hover { background: rgba(var(--primary-rgb), 0.08); }
.club-jump a.is-active { background: var(--primary); color: #fff; }
.club-jump a:focus-visible { outline: 2px solid var(--primary-dark); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  .club-jump a, .club-fold__body, .club-fold__chevron { transition: none; }
}
#club-about, #club-promos, #club-trainers, #club-prices, #club-schedule, #club-posts, #reviews, #club-faq, #club-book { scroll-margin-top: calc(var(--header-h, var(--header-clearance)) + 12px); }
.club-contact { position: static; }
.club-book, .club-contact .profile-message-cta { width: 100%; min-height: 44px; margin: 0; padding: 0 18px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 15px; font-weight: var(--fw-title); line-height: 1; text-decoration: none; cursor: pointer; transition: background 0.18s ease, transform 0.18s ease; }
.club-sheet__actions { grid-column: 1 / -1; grid-row: auto; justify-self: start; align-self: center; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-start; gap: 10px 8px; max-width: 100%; min-width: 0; }
.club-sheet__marks { display: flex; flex-wrap: wrap; align-items: center; gap: 0; min-width: 0; }
.club-sheet__marks .club-rating { margin: 0 8px 0 0; gap: 8px; font-size: 18px; white-space: nowrap; align-items: center; }
.club-sheet__marks .club-rating.is-empty { gap: 8px; }
.club-sheet__marks .club-rating.is-empty .club-rating__count { font-size: 14px; }
.club-sheet__marks .trainer-card__like,
.club-sheet__marks .trainer-card__save,
.club-sheet__marks .trainer-card__share { flex: 0 0 44px; width: 44px; min-width: 44px; height: 44px; }
.club-sheet__marks .trainer-card__like { margin-left: 8px; }
.club-sheet__marks .account-like__tip {
  right: 6px; left: auto; top: 7px; transform: none;
  min-width: 0; height: auto; padding: 0; border-radius: 0;
  background: none; box-shadow: none;
  font-size: 11px; font-weight: var(--fw-title); line-height: 1;
}
.club-sheet__marks .trainer-card__like svg,
.club-sheet__marks .trainer-card__save svg,
.club-sheet__marks .trainer-card__share svg { width: 16px; height: 16px; padding: 0; background: none; box-shadow: none; }
.club-sheet__marks .trainer-card__like:hover svg,
.club-sheet__marks .trainer-card__like:focus-visible svg,
.club-sheet__marks .trainer-card__save:hover svg,
.club-sheet__marks .trainer-card__save:focus-visible svg,
.club-sheet__marks .trainer-card__share:hover svg,
.club-sheet__marks .trainer-card__share:focus-visible svg { background: none; box-shadow: none; }
.club-sheet__actions .club-rating { margin: 0 10px 0 0; gap: 12px; font-size: 18px; white-space: nowrap; }
.club-sheet__actions .club-rating__count { font-size: 15px; white-space: nowrap; }
.club-sheet__actions .club-rating__score { gap: 6px; }
.club-sheet__actions .club-rating__empty, .club-sheet__actions .club-rating__fill { gap: 3px; }
.club-sheet__actions .club-rating__empty svg, .club-sheet__actions .club-rating__fill svg { width: 22px; height: 22px; }
.club-sheet__actions .profile-message-cta,
.club-sheet__actions .contact-mini { width: auto; margin: 0; display: inline-flex; align-items: center; justify-content: center; gap: 6px; border-radius: 999px; font: inherit; font-weight: var(--fw-title); line-height: 1; text-decoration: none; white-space: nowrap; cursor: pointer; }
.club-sheet__actions .profile-message-cta { min-height: 44px; padding: 0 16px; border: 0; background: var(--primary); color: #fff; font-size: 14px; }
.club-sheet__actions .profile-message-cta:hover,
.club-sheet__actions .profile-message-cta:focus-visible { background: var(--primary-dark); color: #fff; }
.club-sheet__actions .contact-mini--book { min-height: 44px; padding: 0 12px; border: 1px solid var(--primary); background: #fff; color: var(--primary); font-size: 13px; }
.club-sheet__actions .contact-mini--book:hover,
.club-sheet__actions .contact-mini--book:focus-visible { background: #fff1ee; color: var(--primary-dark); }
.club-sheet__actions .profile-message-cta svg,
.club-sheet__actions .contact-mini svg { width: 16px; height: 16px; flex: 0 0 auto; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.club-sheet__actions .is-quiet,
.club-sheet__actions .is-quiet:hover,
.club-sheet__actions .is-quiet:focus-visible { background: #e6e8ee; color: var(--muted); border-color: transparent; }
.club-book { width: 100%; justify-self: stretch; }
.club-book:hover, .club-book:focus-visible, .club-contact .profile-message-cta:hover, .club-contact .profile-message-cta:focus-visible { background: var(--primary-dark); transform: translateY(-1px); }
.club-book:active, .club-contact .profile-message-cta:active { transform: translateY(0) scale(0.98); }
.club-contact { scroll-margin-top: 96px; }
.club-contact .profile-message-cta { width: 100%; margin-top: 4px; }
.club-actions { display: grid; gap: 8px; width: 100%; margin-top: 4px; }
.club-contact .club-actions .profile-message-cta,
.club-contact .club-actions .contact-mini { width: 100%; min-height: 44px; margin: 0; padding: 0 14px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; border-radius: 999px; font: inherit; font-size: 14px; font-weight: var(--fw-title); line-height: 1; cursor: pointer; }
.club-contact .club-actions .contact-mini--write { border: 0; background: var(--primary); color: #fff; text-decoration: none; }
.club-contact .club-actions .contact-mini--write:hover,
.club-contact .club-actions .contact-mini--write:focus-visible { background: var(--primary-dark); color: #fff; }
.club-contact .club-actions .contact-mini--book { border: 1px solid var(--primary); background: #fff; color: var(--primary); }
.club-contact .club-actions .contact-mini--book:hover,
.club-contact .club-actions .contact-mini--book:focus-visible { background: #fff1ee; color: var(--primary-dark); }
.club-contact .club-actions .contact-mini svg { width: 16px; height: 16px; flex: 0 0 auto; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.club-book.is-quiet, .club-book.is-quiet:hover, .club-book.is-quiet:focus-visible,
.club-contact .club-actions .contact-mini.is-quiet,
.club-contact .club-actions .contact-mini.is-quiet:hover,
.club-contact .club-actions .contact-mini.is-quiet:focus-visible { background: #e6e8ee; color: var(--muted); border-color: transparent; cursor: pointer; transform: none; }
.club-contact .profile-message-cta.is-quiet, .club-contact .profile-message-cta.is-quiet:hover, .club-contact .profile-message-cta.is-quiet:focus-visible { background: #e6e8ee; color: var(--muted); cursor: pointer; transform: none; }
.club-book svg, .club-contact .profile-message-cta svg { width: 18px; height: 18px; flex: 0 0 auto; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.club-contact .trainer-contacts { display: flex; flex-wrap: wrap; margin-left: 0; }
.club-contact .trainer-contacts__link { transition: transform 0.18s ease, background 0.18s ease; }
.club-contact .trainer-contacts__link:hover { transform: translateY(-2px); background: var(--light-bg); }
.club-contact .trainer-contacts__link:active { transform: translateY(0) scale(0.96); }
.club-contact button.trainer-contacts__link.is-quiet,
.club-contact button.trainer-contacts__link.is-quiet:hover,
.club-contact button.trainer-contacts__link.is-quiet:focus-visible {
  border: 0; margin: 0; padding: 0; font: inherit; color: var(--muted); appearance: none; cursor: pointer; background: transparent; transform: none;
}
.club-contact__row { margin: 0 0 16px; }
.club-contact__row p { margin: 0 0 4px; color: var(--muted); font-size: 13px; line-height: 1.5; }
.club-contact__row strong { display: block; color: var(--dark); font-size: 15px; font-weight: var(--fw-title); line-height: 1.4; white-space: pre-line; }
.club-address-group { min-width: 0; }
.club-address { display: block; max-width: 100%; margin: 0; padding: 0; border: 0; background: none; color: var(--dark); font: inherit; font-size: 15px; font-weight: var(--fw-title); line-height: 1.4; text-align: left; overflow-wrap: normal; cursor: pointer; transition: color 0.18s ease; }
.club-address-group:hover .club-address, .club-address-group:focus-within .club-address { color: var(--primary); }
.club-map-preview { display: block; width: 100%; margin: 8px 0 0; padding: 0; overflow: hidden; border: 1px solid rgba(var(--dark-rgb), 0.06); border-radius: var(--radius-control); background: var(--neutral-bg); cursor: pointer; }
.club-map-preview img { display: block; width: 100%; height: auto; }
.club-map-preview:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.club-contact__row a { color: var(--primary); font-size: 13px; }
${CLUB_REVIEW_CSS}
${CLUB_TRAINER_CSS}
${CLUB_PAGE_MORE_CSS}
@keyframes club-photo { from { opacity: 0.45; } to { opacity: 1; } }
@media (max-width: 1100px) { .club-layout { grid-template-columns: 1fr; } .club-hero { grid-row: 1; } .club-side { grid-column: 1; grid-row: 2; align-self: start; } .club-side__stick { position: static; } .club-main { grid-row: 3; } }
.club-panel .club-group__name { line-height: 1.3; }
@media (prefers-reduced-motion: reduce) {
  .club-gallery img, .club-gallery__open img, .club-gallery__nav, .club-thumbs__nav, .club-thumbs__track button, .club-contact .trainer-contacts__link { transition: none; animation: none; }
  .club-gallery__open:hover img, .club-gallery__nav:hover, .club-gallery__nav:active, .club-thumbs__nav:hover, .club-thumbs__nav:active, .club-thumbs__track button:hover, .club-contact .trainer-contacts__link:hover, .club-contact .trainer-contacts__link:active, .club-contact .profile-message-cta:hover, .club-book:hover, .club-book:active, .club-pass, .club-pass:hover, .club-pass:active, .club-sheet-sport, .club-sheet-sport:hover, .club-passes-more, .club-passes-more:hover, .club-passes-rest, .club-page-more, .club-page-more:hover, .club-page-rest, .club-page-in, .club-about p, .club-about__more, .club-about__more:hover, .club-about__more:active, .club-group, .club-group:hover, .club-group__name, .club-group__coach, .club-day, .club-group-book { transition: none; animation: none; transform: none; }
}
@media (max-width: 960px) { .club-passes { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 767px) {
  .club-sheet__actions { display: grid; grid-template-columns: 1fr 1fr; width: 100%; justify-self: stretch; }
  .club-sheet__marks { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(3, 44px); justify-content: start; align-items: center; }
  .club-sheet__actions .club-rating,
  .club-sheet__marks .club-rating { grid-column: 1 / -1; margin: 0 0 4px; }
  .club-sheet__marks .trainer-card__like { margin-left: 0; }
  .club-sheet__actions .profile-message-cta,
  .club-sheet__actions .contact-mini { width: 100%; }
  .club-actions { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 767px) {
  .club-group { grid-template-columns: minmax(4.5rem, max-content) minmax(0, 1fr); }
  .club-group__name { align-self: start; padding-top: 10px; }
  .club-group__days, .club-group:has(.club-group__coach) .club-group__days { grid-row: 1; justify-self: start; align-self: start; }
  .club-group__coach { grid-column: 1 / -1; }
  .club-group-book, .club-group:has(.club-group__coach) .club-group-book { grid-column: 1 / -1; grid-row: 2; justify-self: end; }
  .club-group:has(.club-group__coach) .club-group-book { grid-row: 3; }
}
@media (max-width: 640px) { .club-gallery { aspect-ratio: 16/11; } .club-logo { width: 56px; height: 56px; } .club-panel, .club-contact { padding: 18px 16px; } .club-passes { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 480px) { .club-passes { grid-template-columns: 1fr; } .club-pass-dialog { padding: 20px 16px 16px; } .club-pass-dialog__price { padding-right: 40px; } .club-group__days { flex-wrap: wrap; gap: 5px; } .club-day { width: 32px; height: 32px; } .club-day.is-on { width: 46px; min-width: 46px; height: 38px; min-height: 38px; } }
@media (max-width: 767px) { .review-item__text { font-size: 15px; } }
`;

const PASS_PREVIEW = 8;

function clubMapPicture(lat: number, lng: number) {
  const ll = `${lng.toFixed(6)},${lat.toFixed(6)}`;
  return `https://static-maps.yandex.ru/1.x/?ll=${ll}&z=18&l=map&size=560,240&lang=ru_RU&pt=${ll},pm2rdm`;
}

function ClubGroupSchedule({
  club,
  trainers,
}: {
  club: Pick<ClubRecord, "slug" | "name" | "trusted" | "sports" | "audiences" | "hours" | "formats" | "groups">;
  trainers: CatalogTrainerCardData[];
}) {
  const program = club.groups.length
    ? club.groups.map((group) => ({
        title: group.title,
        starts: group.starts.map((start) => start || null),
        trainerSlug: group.trainerSlug,
      }))
    : clubProgram(club);
  const rows = withCoaches(program, trainers);
  if (rows.length === 0) {
    return <p className="club-schedule__empty">Уточняйте у клуба</p>;
  }
  return (
    <ul className="club-program">
      {rows.map((row) => {
        const selected = SHORT_DAY.flatMap((name, index) => {
          const start = row.starts[index];
          return start ? [`${name} ${start}`] : [];
        }).join(", ");
        return (
          <li className="club-group" key={`${row.title}-${row.starts.join(".")}`}>
            <div className="club-group__lead">
              <p className="club-group__name">{row.title}</p>
              {row.coach ? (
                <p className="club-group__coach">
                  <UserAvatar name={row.coach.name} src={row.coach.photo} size={32} />
                  <span>{row.coach.name}</span>
                </p>
              ) : null}
            </div>
            <span className="club-group__days" aria-label={selected}>
              {SHORT_DAY.map((name, index) => {
                const start = row.starts[index];
                return (
                  <span key={name} className={start ? "club-day is-on" : "club-day"} aria-hidden="true">
                    <span>{name}</span>
                    {start ? <span className="club-day__time">{start}</span> : null}
                  </span>
                );
              })}
            </span>
            <ProfileBookButton
              slug={club.slug}
              home="club"
              locked={club.trusted === false}
              variant="group"
              keepForOwner
              starts={row.starts}
              groupId={`${row.title}-${row.starts.join(".")}`}
              groupName={row.title}
              clubName={club.name}
              about={row.coach?.slug || undefined}
              note={row.coach ? { name: row.coach.name, photo: row.coach.photo, detail: "" } : null}
            />
          </li>
        );
      })}
    </ul>
  );
}

function passDiscussKey(slug: string) {
  return `trenio-pass:${slug}`;
}

function passCardOf(item: ClubRecord["passes"][number]): PassCard {
  return {
    price: item.price,
    oldPrice: item.oldPrice,
    period: item.period,
    note: item.note,
    featured: item.featured,
  };
}

function PassCopy({ card }: { card: PassCard }) {
  const { text, previous } = passPriceParts(card);
  return (
    <>
      {card.price ? (
        <p className="club-pass-price">
          <b>{card.price} BYN</b>
          {previous ? <s>{previous} BYN</s> : null}
        </p>
      ) : null}
      {card.period ? <strong>{card.period}</strong> : null}
      {text ? <small>{text}</small> : null}
    </>
  );
}

function ClubPassTile({
  item,
  delay,
  onOpen,
}: {
  item: ClubRecord["passes"][number];
  delay?: string;
  onOpen: (item: ClubRecord["passes"][number]) => void;
}) {
  const label = [item.price ? `${item.price} BYN` : "", item.period].filter(Boolean).join(", ");
  return (
    <li style={delay ? { animationDelay: delay } : undefined}>
      <button
        type="button"
        className={item.featured ? "club-pass pass-feature" : "club-pass"}
        aria-haspopup="dialog"
        aria-label={label || "Абонемент"}
        onClick={() => onOpen(item)}
      >
        {item.featured ? <span className="pass-feature__mark" aria-hidden="true" /> : null}
        <PassCopy card={passCardOf(item)} />
      </button>
    </li>
  );
}

function ClubPassDialog({
  item,
  slug,
  locked,
  owned,
  onClose,
}: {
  item: ClubRecord["passes"][number];
  slug: string;
  locked: boolean;
  owned: boolean;
  onClose: () => void;
}) {
  const { user } = useRouteContext({ from: "__root__" });
  const send = useServerFn(sendMessageFn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ask, setAsk] = useState(false);
  const card = passCardOf(item);
  const { text, previous } = passPriceParts(card);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function discuss() {
    if (owned || busy) return;
    if (locked) {
      setAsk(true);
      return;
    }
    if (!user) {
      sessionStorage.setItem(passDiscussKey(slug), JSON.stringify(card));
      const back = `/clubs/${encodeURIComponent(slug)}#club-prices`;
      window.location.href = `/auth/login?redirect=${encodeURIComponent(back)}`;
      return;
    }
    setBusy(true);
    setError("");
    try {
      await send({
        data: {
          trainerProfileSlug: slug,
          body: passCardHtml(card),
          clientId: newMessageClientId(),
        },
      });
      sessionStorage.removeItem(passDiscussKey(slug));
      window.location.href = directMessageHref(user.roles, slug);
    } catch (caught) {
      setBusy(false);
      setError(authErrorMessage(caught));
    }
  }

  return (
    <>
      <CabinetModal
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div
          className={card.featured ? "club-pass-dialog pass-feature" : "club-pass-dialog"}
          role="dialog"
          aria-modal="true"
          aria-labelledby="club-pass-title"
        >
          {card.featured ? <span className="pass-feature__mark" aria-hidden="true" /> : null}
          <button type="button" className="club-pass-dialog__close" aria-label="Закрыть" onClick={onClose}>
            ×
          </button>
          {card.price ? (
            <p className="club-pass-dialog__price" id="club-pass-title">
              <b>{card.price} BYN</b>
              {previous ? <s>{previous} BYN</s> : null}
            </p>
          ) : (
            <strong id="club-pass-title">Абонемент</strong>
          )}
          {card.period ? <strong>{card.period}</strong> : null}
          {text ? <p className="club-pass-dialog__text">{text}</p> : null}
          {owned ? null : (
            <button type="button" className="club-pass-dialog__go" disabled={busy} onClick={() => void discuss()}>
              {busy ? "Открываем диалог…" : "Обсудить"}
            </button>
          )}
          {error ? <p className="club-pass-dialog__error">{error}</p> : null}
        </div>
      </CabinetModal>
      <UnconfirmedContactDialog slug={slug} open={ask} onOpenChange={setAsk} club />
    </>
  );
}

function ClubJump({ items }: { items: { id: string; label: string }[] }) {
  const key = items.map((item) => item.id).join("|");
  const navigate = useNavigate();
  const [current, setCurrent] = useState(items[0]?.id ?? "");
  const lock = useRef<string | null>(null);
  const shown = useRef(items[0]?.id ?? "");
  const release = useRef<(() => void) | null>(null);
  useEffect(() => {
    const ids = key.split("|").filter(Boolean);
    if (ids.length === 0) return;
    let frame = 0;
    const choose = () => {
      const header = document.querySelector("header")?.getBoundingClientRect().height ?? 0;
      const line = header + 12;
      const held = shown.current;
      const index = Math.max(0, ids.indexOf(held));
      let active = held || ids[0] || "";
      for (let i = index + 1; i < ids.length; i += 1) {
        const node = document.getElementById(ids[i] ?? "");
        if (node && node.getBoundingClientRect().top <= line) active = ids[i] ?? active;
      }
      const here = document.getElementById(active);
      if (!here || here.getBoundingClientRect().top > line + 48) {
        let back = ids[0] ?? "";
        for (const id of ids) {
          const node = document.getElementById(id);
          if (node && node.getBoundingClientRect().top <= line) back = id;
        }
        active = back;
      }
      return active;
    };
    const sync = () => {
      frame = 0;
      if (lock.current) return;
      const active = choose();
      if (!active || active === shown.current) return;
      shown.current = active;
      setCurrent(active);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(sync);
    };
    sync();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [key]);
  function go(event: MouseEvent<HTMLAnchorElement>, id: string) {
    event.preventDefault();
    const node = document.getElementById(id);
    if (!node) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const header = document.querySelector("header")?.getBoundingClientRect().height ?? 0;
    const top = Math.max(0, node.getBoundingClientRect().top + window.scrollY - header - 12);
    release.current?.();
    lock.current = id;
    shown.current = id;
    setCurrent(id);
    window.dispatchEvent(new CustomEvent("trenio-club-fold", { detail: id }));
    if (Math.abs(top - window.scrollY) < 2 || reduce) {
      lock.current = null;
      return;
    }
    let timer = 0;
    const done = () => {
      window.clearTimeout(timer);
      window.removeEventListener("scrollend", done);
      if (release.current === done) release.current = null;
      if (lock.current === id) lock.current = null;
    };
    release.current = done;
    window.addEventListener("scrollend", done);
    timer = window.setTimeout(done, 1600);
    void navigate({
      hash: id,
      resetScroll: false,
      hashScrollIntoView: { behavior: "smooth", block: "start" },
    });
  }
  if (items.length === 0) return null;
  return (
    <nav
      className="club-jump"
      aria-label="Разделы страницы"
      onClickCapture={(event) => {
        if ((event.target as HTMLElement).closest("a")) event.preventDefault();
      }}
    >
      {items.map((item) => (
        <a
          key={item.id}
          href={`#${item.id}`}
          className={current === item.id ? "is-active" : undefined}
          aria-current={current === item.id ? "true" : undefined}
          onClick={(event) => go(event, item.id)}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}

function ClubAbout({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [overflow, setOverflow] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      if (open) return;
      const line = Number.parseFloat(getComputedStyle(node).lineHeight) || 24;
      setOverflow(node.scrollHeight > node.clientHeight + line / 2);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text, open]);
  return (
    <>
      <div ref={ref} className={open ? "club-about__text is-open" : "club-about__text"}>
        <ReviewHtml html={text} blocks />
      </div>
      {overflow ? (
        <button type="button" className="club-about__more" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? "Свернуть" : "Читать полностью"}
        </button>
      ) : null}
    </>
  );
}

function ClubPasses({
  passes,
  slug,
  locked,
}: {
  passes: ClubRecord["passes"];
  slug: string;
  locked: boolean;
}) {
  const { user, messaging } = useRouteContext({ from: "__root__" });
  const send = useServerFn(sendMessageFn);
  const owned = messaging.ownedSlugs.includes(slug);
  const narrow = useIsMobile();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<ClubRecord["passes"][number] | null>(null);
  const started = useRef(false);
  const first = passes.slice(0, PASS_PREVIEW);
  const rest = passes.slice(PASS_PREVIEW);
  useEffect(() => {
    if (!user || locked || owned || started.current) return;
    const raw = sessionStorage.getItem(passDiscussKey(slug));
    if (!raw) return;
    started.current = true;
    let card: PassCard | null = null;
    try {
      const parsed = JSON.parse(raw) as Partial<PassCard>;
      if (parsed && typeof parsed.note === "string") {
        card = {
          price: typeof parsed.price === "string" ? parsed.price : "",
          oldPrice: typeof parsed.oldPrice === "string" ? parsed.oldPrice : "",
          period: typeof parsed.period === "string" ? parsed.period : "",
          note: parsed.note,
          featured: parsed.featured === true,
        };
      }
    } catch {
      card = null;
    }
    if (!card) {
      sessionStorage.removeItem(passDiscussKey(slug));
      return;
    }
    void send({
      data: { trainerProfileSlug: slug, body: passCardHtml(card), clientId: newMessageClientId() },
    })
      .then(() => {
        sessionStorage.removeItem(passDiscussKey(slug));
        window.location.href = directMessageHref(user.roles, slug);
      })
      .catch(() => {
        started.current = false;
      });
  }, [user, locked, owned, slug, send]);
  if (passes.length === 0) {
    return <p className="club-schedule__empty">Уточняйте у клуба</p>;
  }
  return (
    <>
      <ul className="club-passes">
        {first.map((item) => (
          <ClubPassTile key={item.id} item={item} onOpen={setChosen} />
        ))}
      </ul>
      {rest.length > 0 ? (
        <div className={open ? "club-passes-rest is-open" : "club-passes-rest"}>
          <ul className="club-passes" inert={open || narrow ? undefined : true}>
            {rest.map((item, index) => (
              <ClubPassTile key={item.id} item={item} delay={`${Math.min(index, 10) * 45}ms`} onOpen={setChosen} />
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
      {chosen ? (
        <ClubPassDialog
          item={chosen}
          slug={slug}
          locked={locked}
          owned={owned}
          onClose={() => setChosen(null)}
        />
      ) : null}
    </>
  );
}

const EDIT_ICON = "M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z";

function ClubPage() {
  const { club, reviews, trainers, blog } = Route.useLoaderData();
  const { trainer: openTrainer } = Route.useSearch();
  const navigate = useNavigate();
  const { user } = useRouteContext({ from: "__root__" });
  const opened = trainers.find((row) => row.slug === openTrainer) ?? null;
  const photos =
    club.photos.length > 0 ? club.photos : [{ path: clubCover(club), caption: "" }];
  const [photoIndex, setPhotoIndex] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [mapPicture, setMapPicture] = useState(true);
  const addressLine = [club.city, club.district, club.address].filter(Boolean).join(", ");
  const addressLabel = addressLine.replace(/(пр-т|пр\.|ул\.|пер\.|б-р|просп\.)\s+/gi, "$1\u00a0");
  const mapPoint = club.addressLat != null && club.addressLng != null && !club.onlineOnly;
  const thumbsRef = useRef<HTMLDivElement>(null);
  const photoCount = useRef(photos.length);
  photoCount.current = photos.length;
  const galleryDrag = useRef<{ x: number; y: number } | null>(null);
  const gallerySwiped = useRef(false);
  const unbindGallery = useRef<(() => void) | null>(null);
  const bindGallery = useRef((node: HTMLDivElement | null) => {
    unbindGallery.current?.();
    unbindGallery.current = null;
    if (!node) return;
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const target = event.target;
      if (target instanceof Element && target.closest(".club-gallery__nav, .media-button, .vjs-control")) return;
      galleryDrag.current = { x: event.clientX, y: event.clientY };
      gallerySwiped.current = false;
    };
    const move = (event: PointerEvent) => {
      const start = galleryDrag.current;
      if (!start || gallerySwiped.current) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
      gallerySwiped.current = true;
      galleryDrag.current = null;
      const count = photoCount.current;
      if (count < 2) return;
      setPhotoIndex((index) => (index + (dx < 0 ? 1 : -1) + count) % count);
    };
    const finish = () => {
      galleryDrag.current = null;
    };
    const blockDrag = (event: Event) => event.preventDefault();
    node.addEventListener("pointerdown", down, true);
    node.addEventListener("dragstart", blockDrag);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    unbindGallery.current = () => {
      node.removeEventListener("pointerdown", down, true);
      node.removeEventListener("dragstart", blockDrag);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  }).current;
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
  const confirmed = club.trusted === true;
  const scheduleRows = club.groups.length ? club.groups : clubProgram(club);
  const showPrices = club.passes.length > 0 || !confirmed;
  const showSchedule = scheduleRows.length > 0 || !confirmed;
  const showReviews = reviews.summary.reviewCount > 0 || !confirmed;
  const jump = [
    { id: "club-about", label: "О нас" },
    club.promotions.length > 0 ? { id: "club-promos", label: "Акции" } : null,
    trainers.length > 0 ? { id: "club-trainers", label: "Тренеры" } : null,
    showPrices ? { id: "club-prices", label: "Абонементы и цены" } : null,
    showSchedule ? { id: "club-schedule", label: "Группы и расписание" } : null,
    blog && blog.posts.length > 0 ? { id: "club-posts", label: "Статьи" } : null,
    showReviews ? { id: "reviews", label: "Отзывы" } : null,
    club.questions.length > 0 ? { id: "club-faq", label: "Вопросы" } : null,
  ].filter((item): item is { id: string; label: string } => item != null);
  useEffect(() => {
    if (window.location.hash !== "#club-offer-schedule") return;
    history.replaceState(null, "", "#club-schedule");
    document.getElementById("club-schedule")?.scrollIntoView();
  }, []);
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
          <header className="club-hero">
            <div
              ref={bindGallery}
              className="club-gallery"
              onClickCapture={(event) => {
                if (!gallerySwiped.current) return;
                gallerySwiped.current = false;
                event.preventDefault();
                event.stopPropagation();
              }}
            >
              {photos[photoIndex].kind === "video" ? (
                <div className="club-gallery__video">
                  <ClubVideo
                    src={photos[photoIndex].path}
                    title={photos[photoIndex].caption || `Видео ${photoIndex + 1}`}
                    fill
                    active={viewer == null}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  className="club-gallery__open"
                  aria-label={`Открыть фото ${photoIndex + 1}`}
                  onClick={() => setViewer(photoIndex)}
                >
                  <img key={photoIndex} src={photos[photoIndex].path} alt={photos[photoIndex].caption} draggable={false} />
                </button>
              )}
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
                      aria-label={photo.kind === "video" ? `Видео ${index + 1}` : `Фото ${index + 1}`}
                      onClick={() => setPhotoIndex(index)}
                    >
                      {photo.kind === "video" ? (
                        <>
                          <video src={`${photo.path}#t=0.1`} muted playsInline preload="metadata" aria-hidden="true" />
                          <svg className="club-thumb-play" viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="12" cy="12" r="8" />
                            <path d="M10.5 9.2v5.6L16 12z" />
                          </svg>
                        </>
                      ) : (
                        <img src={photo.path} alt={photo.caption} />
                      )}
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
          <div className="club-main">
              <section className="club-panel club-about" id="club-about">
              <div className="club-sheet">
                <span className="club-logo">
                  <img src={clubLogoSrc(club.logoPath)} alt="" />
                  <ClubSeal trusted={club.trusted === true} />
                </span>
                <div className="club-sheet__titles">
                  <div className="club-sheet__name">
                    <h1>{club.name}</h1>
                    {club.headline ? <p className="club-sheet__headline">{club.headline}</p> : null}
                  </div>
                  {club.viewerCanEdit ? (
                    club.viewerStaff ? (
                      <Link
                        className="profile-edit"
                        to="/admin/clubs/$slug"
                        params={{ slug: club.slug }}
                        aria-label="Редактировать клуб"
                        title="Редактировать клуб"
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d={EDIT_ICON} />
                        </svg>
                      </Link>
                    ) : (
                      <Link
                        className="profile-edit"
                        to="/me/clubs/$slug"
                        params={{ slug: club.slug }}
                        aria-label="Редактировать свой клуб"
                        title="Редактировать свой клуб"
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d={EDIT_ICON} />
                        </svg>
                      </Link>
                    )
                  ) : null}
                </div>
                <div className="club-sheet__actions">
                  <div className="club-sheet__marks">
                    {hasRating || !confirmed ? <ClubRating summary={reviews.summary} /> : null}
                    <ClubLikeButton
                      slug={club.slug}
                      className="trainer-card__like"
                      count={club.likeCount ?? 0}
                      own={Boolean(club.viewerMember)}
                    />
                    <FavoriteButton
                      target={{ type: "club", slug: club.slug }}
                      className="trainer-card__save"
                    />
                    <ShareProfileButton
                      path={`/clubs/${club.slug}`}
                      className="trainer-card__share"
                      label="Скопировать ссылку на клуб"
                    />
                  </div>
                  <ProfileDirectButton
                    slug={club.slug}
                    label="Написать"
                    track="club"
                    locked={club.trusted === false}
                    keepForOwner
                  />
                  <ProfileBookButton slug={club.slug} home="club" locked={club.trusted === false} compact keepForOwner />
                </div>
                {club.sports.length > 0 ? (
                  <div className="club-meta">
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
                  </div>
                ) : null}
                {club.sheetLine ? <p className="club-sheet__lead">{club.sheetLine}</p> : null}
                {club.status !== "published" ? (
                  <span className="club-preview">Предпросмотр: {CLUB_STATUS_LABEL[club.status]}</span>
                ) : null}
              </div>
              {reviewPlainText(club.about) ? (
                <div className="club-about__copy">
                  <h2 id="club-about-title">О нас</h2>
                  <ClubAbout text={club.about} />
                </div>
              ) : null}
              </section>
          <MediaViewer
            slides={photos.map((photo, index) => ({
              key: `${photo.path}-${index}`,
              src: photo.path,
              caption: photo.caption,
              kind: photo.kind === "video" ? "video" : "photo",
            }))}
            start={viewer}
            onClose={() => setViewer(null)}
            label="Фото"
            prevLabel="Предыдущее фото"
            nextLabel="Следующее фото"
          />
              {club.promotions.length > 0 ? (
                <section className="club-panel" id="club-promos" aria-labelledby="club-offers-title">
                  <h2 id="club-offers-title">Акции</h2>
                  <ul className="club-offers">
                    {club.promotions.map((item) => (
                      <li key={item.id}>
                        <strong>{item.title}</strong>
                        {item.text ? <p>{item.text}</p> : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <ClubTrainerList
                trainers={trainers}
                clubSlug={club.slug}
                clubTrusted={club.trusted !== false}
                onOpen={(slug) => {
                  void navigate({ to: "/clubs/$slug", params: { slug: club.slug }, search: { trainer: slug } });
                }}
              />
              {showPrices ? (
                <ClubFold id="club-prices" titleId="club-prices-title" title="Абонементы и цены" className="club-panel">
                  <ClubPasses passes={club.passes} slug={club.slug} locked={club.trusted === false} />
                </ClubFold>
              ) : null}
              {showSchedule ? (
                <ClubFold id="club-schedule" titleId="club-schedule-title" title="Группы и расписание" className="club-panel">
                  <ClubGroupSchedule club={club} trainers={trainers} />
                </ClubFold>
              ) : null}
              {blog && blog.posts.length > 0 ? (
                <div id="club-posts">
                  <TrainerBlogTile nick={blog.nick} posts={blog.posts} />
                </div>
              ) : null}
              {showReviews ? <ClubReviewSection slug={club.slug} state={reviews} signedIn={Boolean(user)} /> : null}
              {club.questions.length > 0 ? (
                <section className="club-panel" id="club-faq" aria-labelledby="club-faq-title">
                  <h2 id="club-faq-title">Вопросы и ответы</h2>
                  <dl className="club-faq">
                    {club.questions.map((item) => (
                      <div key={item.id}>
                        <dt>{item.question}</dt>
                        <dd>{item.answer}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ) : null}
          </div>
            <aside className="club-side">
              <div className="club-side__stick">
              <ClubJump items={jump} />
              <div className="club-side__book">
              <div className="club-contact" id="club-book" aria-label="Адрес и контакты">
              <h2>Адрес и контакты</h2>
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
                    <div className="club-address-group">
                      <button
                        type="button"
                        className="club-address"
                        aria-haspopup="dialog"
                        onClick={() => setMapOpen(true)}
                      >
                        {addressLabel}
                      </button>
                      {mapPoint && mapPicture ? (
                        <button
                          type="button"
                          className="club-map-preview"
                          aria-label={`Карта: ${addressLine}`}
                          onClick={() => setMapOpen(true)}
                        >
                          <img
                            src={clubMapPicture(club.addressLat as number, club.addressLng as number)}
                            alt=""
                            width={560}
                            height={240}
                            onError={() => setMapPicture(false)}
                          />
                        </button>
                      ) : null}
                    </div>
                  )}
                </div>
              ) : null}
              {club.hours ? (
                <div className="club-contact__row">
                  <p>Время работы</p>
                  <strong>{club.hours}</strong>
                </div>
              ) : null}
              <ClubContactIcons contacts={club.contacts} slug={club.slug} locked={club.trusted === false} />
              <div className="club-actions">
                <ProfileDirectButton
                  slug={club.slug}
                  label="Написать"
                  track="club"
                  compact
                  locked={club.trusted === false}
                  keepForOwner
                />
                <ProfileBookButton slug={club.slug} home="club" locked={club.trusted === false} compact keepForOwner />
              </div>
              </div>
              {club.trusted === false ? <ClubOwnerClaim slug={club.slug} /> : null}
              </div>
              </div>
            </aside>
        </article>
      </main>
      <SiteFooter />
      {mapOpen ? (
        <ClubMapDialog
          label={addressLine}
          lat={club.addressLat}
          lng={club.addressLng}
          onClose={() => setMapOpen(false)}
        />
      ) : null}
      {opened ? (
        <TrainerPageDialog
          slug={opened.slug}
          name={opened.name}
          onClose={() => {
            void navigate({ to: "/clubs/$slug", params: { slug: club.slug }, search: {} });
          }}
        />
      ) : null}
    </div>
  );
}
