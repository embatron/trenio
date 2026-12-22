import { Link, useRouteContext, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { favoriteBadgeCount, useOptionalFavorites } from "@/components/favorites-store";
import { useMessaging } from "@/components/messages/messages-live";
import { getAdminShellFn } from "@/lib/admin/shell";
import { useCabinetLive } from "@/components/cabinet-live";
import { logoutFn } from "@/lib/auth/functions";
import { logoutWithShell } from "@/lib/native/shell";
import { useLiveAvatar } from "@/lib/auth/live-avatar";
import { getCabinetPath, hasAnyRole, isStaff } from "@/lib/auth/roles";
import { getAccountMenuCountsFn } from "@/lib/cabinet";
import { safeReturnPath } from "@/lib/auth/return-path";
import type { UserRole } from "@/lib/auth/types";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import { menuTopCityColumns, type CityCatalogPage } from "@/lib/catalog/city-pages";
import { CabinetMark, type CabinetIcon } from "@/components/cabinet-mark";
import { clubOpenFace, clubSlugFromPath } from "@/lib/clubs/workspace";
import { listAdminClubsFn, listOwnClubsFn } from "@/lib/clubs/functions";
import { listOwnTrainingClubsFn } from "@/lib/clubs/trainers";
import { CatalogSearchForm } from "@/components/catalog-search-form";
import { InstagramIcon, TelegramIcon, ThreadsIcon } from "@/components/brand-icons";
import { MESSAGE_ENVELOPE } from "@/components/messages/direct-mark";
import { HeaderBell } from "@/components/notices/header-bell";
import { InstallBanner } from "@/components/install-banner";
import { MessagePush } from "@/components/message-push";
import { UserAvatar } from "@/components/user-avatar";
import { listPublishedSportCategories } from "@/lib/catalog/sport-taxonomy";
import { getTrainerMenuCountsFn } from "@/lib/catalog/trainer-views";
import { TRAINER_INVITE_LINE } from "@/lib/catalog/trainer-welcome";
import { SITE_EMAIL, SITE_INSTAGRAM_URL, SITE_THREADS_URL } from "@/lib/seo/site";
import { PORTAL_TELEGRAM_URL } from "@/lib/site-texts/defaults";

const CHROME_CSS = `
.site-header {
  position: sticky; top: 0; z-index: 300;
  --form-audience-w: 131px;
  --form-format-w: 157px;
  --form-sport-w-header: 211px;
  --form-location-w-header: 147px;
  background: transparent;
  backdrop-filter: none; -webkit-backdrop-filter: none;
  transition: background-color 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
  border-bottom: 1px solid transparent;
}
body.is-search-docked .site-header,
.site-header.is-scrolled {
  background: #fff;
  box-shadow: 0 1px 0 rgba(var(--dark-rgb), 0.06);
  border-bottom-color: rgba(var(--primary-rgb), 0.12);
}
.site-header .logo { position: relative; }
.site-header .logo__img--color,
.site-header .logo__img--on-dark { transition: opacity 0.28s ease; }
.site-header .logo__img--on-dark {
  position: absolute; left: 0; top: 50%; display: block; opacity: 0;
  transform: translateY(-50%);
}
.site-header.is-on-dark:not(.is-scrolled):not(.is-menu-open) .logo__img--color { opacity: 0; }
.site-header.is-on-dark:not(.is-scrolled):not(.is-menu-open) .logo__img--on-dark { opacity: 1; }
.site-header.is-on-dark:not(.is-scrolled):not(.is-menu-open) .icon-btn,
.site-header.is-on-dark:not(.is-scrolled):not(.is-menu-open) .account-face,
.site-header.is-on-dark:not(.is-scrolled):not(.is-menu-open) .account-face__nick {
  color: #fff;
}
.site-header.is-on-dark:not(.is-scrolled):not(.is-menu-open) .favorite-count:not(.has-items) .favorite-count__n {
  color: rgba(255, 255, 255, 0.72);
}
.site-header.is-menu-open,
body.is-search-docked .site-header.is-menu-open {
  background: var(--white);
  backdrop-filter: none; -webkit-backdrop-filter: none;
  box-shadow: none;
  border-bottom-color: transparent;
  overflow: visible;
}

.site-header__inner {
  width: 100%; max-width: var(--layout-max); margin: 0 auto; padding: 24px var(--layout-gutter);
  display: flex; align-items: center; justify-content: space-between; column-gap: 28px;
}
.site-header__search {
  min-width: 0; max-width: none; max-height: none; overflow: hidden; opacity: 0; visibility: hidden; pointer-events: none;
  display: flex; align-items: center; justify-content: flex-start;
  transition: opacity 0.2s ease;
}
body.is-search-docked .site-header__search {
  max-width: none; max-height: none; opacity: 1; visibility: visible; overflow: visible; pointer-events: auto;
}
.search-block--header { width: min(100%, 700px); max-width: 100%; min-width: 0; }
.search-block--header .search-shell {
  width: 100%; max-width: 100%; min-width: 0; min-height: 48px; padding: 2px 3px;
  background: var(--white); border: 1px solid rgba(var(--dark-rgb), 0.08); border-radius: 999px;
  box-shadow: 0 4px 18px rgba(var(--dark-rgb), 0.06);
  display: grid; grid-template-columns: minmax(0, 160fr) minmax(0, 240fr) minmax(0, 180fr) 44px;
  align-items: center; gap: 0; text-align: left;
}
.search-block--header .search-field { min-width: 0; height: 44px; display: flex; align-items: center; gap: 5px; padding: 0 8px; }
.search-block--header .search-field.intent-select { position: relative; }
.search-block--header .search-field + .search-field { border-left: 1px solid var(--line); }
.search-block--header .search-icon { flex: 0 0 auto; display: grid; place-items: center; color: var(--muted); }
.search-block--header .search-icon svg,
.search-block--header .intent-dropdown__trigger svg { width: 16px; height: 16px; stroke: currentColor; stroke-width: var(--icon-stroke); fill: none; stroke-linecap: round; stroke-linejoin: round; }
.search-block--header .intent-dropdown__trigger {
  display: inline-flex; align-items: center; justify-content: space-between; gap: 7px;
  width: 100%; min-width: 0; min-height: 44px; height: 100%; padding: 0; border: 0; background: transparent;
  color: var(--text); font-size: 14px; font-weight: 500; cursor: pointer; white-space: nowrap; overflow: hidden;
}
.search-block--header .intent-dropdown__value { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.search-block--header .intent-dropdown__trigger svg { color: var(--muted); flex: 0 0 auto; }
.search-block--header .field-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.search-block--header .combo-select { position: relative; min-width: 0; }
.search-block--header .combo-input {
  width: 100%; min-width: 0; border: 0; outline: 0; padding: 0; background: transparent;
  color: var(--text); font-size: 14px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.search-block--header .combo-input::placeholder { color: var(--muted); }
.search-block--header .combo-menu {
  position: absolute; z-index: 5; top: calc(100% + 6px); left: 0; right: 0;
  min-width: 180px; padding: 4px; border: 1px solid rgba(var(--dark-rgb), 0.08);
  border-radius: var(--card-radius); background: var(--white); box-shadow: 0 18px 46px rgba(var(--dark-rgb), 0.13); display: none;
}
.search-block--header .combo-select.is-open .combo-menu { display: grid; gap: 1px; }
.search-block--header .combo-select[data-combo="location"] .combo-menu { max-height: 280px; overflow-y: auto; }
.search-block--header .combo-option {
  border: 0; width: 100%; min-height: 32px; padding: 0 8px; border-radius: var(--radius-control);
  background: transparent; color: var(--text); cursor: pointer; font-size: 14px; font-weight: var(--fw-title); text-align: left;
}
.search-block--header .combo-option:hover,
.search-block--header .combo-option.is-active { background: var(--light-bg); color: var(--primary-dark); }
.search-block--header .search-submit {
  width: 44px; height: 44px; border: 0; border-radius: 50%; background: var(--primary); color: #fff;
  cursor: pointer; display: grid; place-items: center;
}
.search-block--header .search-submit svg { width: 17px; height: 17px; stroke: currentColor; stroke-width: var(--icon-stroke); fill: none; stroke-linecap: round; stroke-linejoin: round; }
.logo {
  display: inline-flex; align-items: center; justify-content: flex-start;
  min-height: 44px; flex: 0 0 auto; line-height: 0; text-decoration: none;
}
.logo__img { display: block; height: 28px; width: auto; }
.logo__img--on-dark, .logo__img--knockout { display: none; }
.site-header .logo__img { height: 26px; }
.site-footer__brand .logo__img--color,
.site-footer__brand .logo__img--knockout { display: none; }
.site-footer__brand .logo__img--on-dark { display: block; }
.site-header__nav { display: flex; align-items: center; gap: 6px; }
.icon-btn {
  width: 44px; height: 44px; border-radius: 999px; border: 0;
  background: transparent; display: inline-grid; place-items: center;
  color: var(--dark); cursor: pointer;
  transition: color 0.28s ease, transform 0.18s ease;
  text-decoration: none;
}
.icon-btn:hover, .icon-btn[aria-current="page"] { background: transparent; color: var(--primary); transform: none; }
.icon-btn svg { width: 20px; height: 20px; stroke: currentColor; fill: none; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.favorite-count {
  display: inline-grid; grid-template-columns: 20px max-content; align-items: center; justify-content: center;
  column-gap: 2px; width: 44px; height: 44px;
}
.count-glyph { display: contents; }
.favorite-count__n {
  color: var(--muted); font-size: 11px; font-weight: 500; line-height: 1;
  font-variant-numeric: tabular-nums; pointer-events: none;
}
.message-count.has-items .favorite-count__n {
  min-width: 14px; height: 14px; padding: 0 3px; border-radius: 999px;
  background: var(--primary); color: #fff; font-size: 9px; font-weight: var(--fw-title);
  line-height: 14px; text-align: center;
}
.message-count.has-items { color: var(--primary); }
.notice-bell { position: relative; }
.notice-panel {
  position: absolute; z-index: 40; top: calc(100% + 6px); right: 0; width: min(360px, calc(100vw - 32px));
  max-height: min(320px, calc(100vh - var(--header-h, 72px) - 16px)); overflow: auto;
  padding: 8px; border: 1px solid rgba(var(--dark-rgb), 0.08); border-radius: var(--card-radius);
  background: var(--white); box-shadow: 0 18px 46px rgba(var(--dark-rgb), 0.13);
}
.notice-panel__bar {
  position: sticky; top: 0; z-index: 1; display: flex; align-items: center; justify-content: space-between;
  gap: 12px; min-height: 44px; padding: 0 8px; background: var(--white);
}
.notice-panel__bar strong { font-size: 14px; font-weight: var(--fw-title); }
.notice-panel__all {
  min-height: 44px; padding: 0 4px; border: 0; background: transparent; color: var(--primary);
  font: inherit; font-size: 13px; cursor: pointer;
}
.notice-panel__empty { margin: 0; padding: 8px 8px 16px; color: var(--muted); font-size: 14px; }
.notice-skeleton {
  display: grid; grid-template-columns: 36px minmax(0, 1fr); column-gap: 10px; align-items: center;
  min-height: 56px; padding: 8px;
}
.notice-skeleton__mark { width: 36px; height: 36px; border-radius: 999px; }
.notice-skeleton__copy { display: grid; gap: 8px; }
.notice-list { list-style: none; margin: 0; padding: 0; }
.notice-row {
  display: grid; grid-template-columns: 36px minmax(0, 1fr) auto; column-gap: 10px; row-gap: 2px;
  align-items: center; min-height: 56px; padding: 8px; border-radius: var(--radius-control);
  color: var(--dark); text-decoration: none;
}
.notice-row:hover { background: var(--light-bg); }
.notice-row__icon {
  position: relative; grid-row: 1 / span 2; display: grid; place-items: center; width: 36px; height: 36px;
  border-radius: 999px; background: var(--light-bg); color: var(--muted);
}
.notice-row__icon svg {
  width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke);
  stroke-linecap: round; stroke-linejoin: round;
}
.notice-row__kind { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.notice-row.is-unread .notice-row__icon { color: var(--primary); background: rgba(var(--primary-rgb), 0.12); }
.notice-row.is-unread .notice-row__title { color: var(--primary); }
.notice-row__title {
  grid-column: 2; grid-row: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 14px; font-weight: var(--fw-title);
}
.notice-row time { grid-column: 3; grid-row: 1; color: var(--muted); font-size: 12px; white-space: nowrap; }
.notice-row__detail {
  grid-column: 2 / span 2; grid-row: 2; color: var(--muted); font-size: 13px; line-height: 1.35;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
@media (max-width: 767px) {
  .notice-panel {
    position: fixed; top: var(--header-h, 72px); left: var(--layout-gutter); right: var(--layout-gutter); width: auto;
  }
}
.account-face {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  min-width: 44px; min-height: 44px; max-width: 210px;
  padding-right: 2px; border-radius: 999px; color: var(--dark); text-decoration: none;
  transition: color 0.28s ease;
}
.account-face__nick {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 13px; font-weight: var(--fw-title); letter-spacing: -0.01em;
}
.account-face:hover .account-face__nick { color: var(--primary); }
.account-menu { position: relative; }
.account-menu__panel {
  display: none; position: absolute; z-index: 40; top: 100%; right: 0; padding-top: 8px;
}
.account-menu.is-open .account-menu__panel { display: block; }
.account-menu__card {
  min-width: 220px; padding: 6px; border: 1px solid rgba(var(--primary-rgb), 0.14);
  border-radius: var(--card-radius); background: var(--light-bg);
  box-shadow: 0 18px 46px rgba(var(--primary-rgb), 0.16); display: grid;
}
.account-menu__item {
  min-height: 44px; padding: 0 12px; border: 0; border-radius: var(--radius-control);
  background: transparent; color: var(--text); display: flex; align-items: center; gap: 10px;
  font: inherit; font-size: 14px; font-weight: var(--fw-title); text-align: left;
  text-decoration: none; cursor: pointer; white-space: nowrap;
}
.account-menu__item svg { width: 18px; height: 18px; stroke: currentColor; fill: none; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; flex: 0 0 auto; }
.account-menu__item:hover { background: var(--white); color: var(--primary-dark); }
.account-menu__item.is-current,
.account-menu__item.active,
.account-menu__item[aria-current="page"] { background: rgba(var(--primary-rgb), 0.1); color: var(--primary-dark); }
.account-menu__item.is-current:hover,
.account-menu__item.active:hover,
.account-menu__item[aria-current="page"]:hover { background: rgba(var(--primary-rgb), 0.1); color: var(--primary-dark); }
.account-menu__count { margin-left: auto; min-width: 1.5em; color: var(--muted); font-size: 11px; font-weight: var(--fw-ui); font-variant-numeric: tabular-nums; line-height: 1; text-align: right; white-space: nowrap; }
.account-menu__count.is-hot { color: var(--primary); }
.account-menu__rule { height: 1px; margin: 4px 8px; background: rgba(var(--primary-rgb), 0.16); }
.account-menu__logout { color: var(--muted); }
.account-menu__logout:hover { color: var(--primary-dark); }
.account-menu__logout:disabled { cursor: default; opacity: 0.7; }
.burger-btn { position: relative; width: 44px; padding: 0; min-width: 0; }
.burger-btn__bars { display: inline-flex; flex-direction: column; gap: 5px; }
.burger-btn__bars span { width: 20px; height: 2px; background: currentColor; border-radius: 2px; transition: transform 0.2s ease, opacity 0.2s ease; }
.burger-btn[aria-expanded="true"] .burger-btn__bars span:nth-child(1) { transform: translateY(7px) rotate(45deg); }
.burger-btn[aria-expanded="true"] .burger-btn__bars span:nth-child(2) { opacity: 0; }
.burger-btn[aria-expanded="true"] .burger-btn__bars span:nth-child(3) { transform: translateY(-7px) rotate(-45deg); }
.burger-btn__label { display: none; }
.notice-mark { flex: 0 0 auto; color: var(--primary); font-size: 10px; font-weight: var(--fw-heading); line-height: 1; }
.burger-btn .notice-mark { position: absolute; top: 4px; right: 4px; font-size: 11px; pointer-events: none; }


.mega-overlay {
  position: fixed; inset: 0; z-index: 290; background: rgba(var(--dark-rgb), 0.46);
  opacity: 0; pointer-events: none;
  transition: opacity 0.28s cubic-bezier(0.4, 0, 0.2, 1);
}
.mega-overlay.is-open { opacity: 1; pointer-events: auto; }
.mega-panel {
  position: absolute; left: 0; right: 0; top: 100%; z-index: 30;
  width: 100%;
  max-height: 0; overflow: hidden; overscroll-behavior: auto;
  transform: translate3d(0, -10px, 0);
  background: var(--white);
  box-shadow: 0 28px 56px rgba(var(--primary-rgb), 0.16);
  opacity: 0; pointer-events: none; visibility: hidden;
  transition: opacity 0.28s cubic-bezier(0.4, 0, 0.2, 1), transform 0.32s cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 0.28s;
}
.mega-panel.is-open {
  max-height: calc(100dvh - var(--header-h, var(--header-clearance)));
  overflow: auto; overscroll-behavior: contain;
  opacity: 1; transform: translate3d(0, 0, 0); pointer-events: auto; visibility: visible;
  transition: opacity 0.28s cubic-bezier(0.4, 0, 0.2, 1), transform 0.32s cubic-bezier(0.22, 1, 0.36, 1), visibility 0s;
}
.mega-panel::before {
  content: ""; position: sticky; top: 0; z-index: 4; display: block; height: 3px;
  background: var(--primary);
}
.mega-cats {
  position: sticky; top: 3px; z-index: 3;
  background: var(--white);
  border-bottom: 1px solid var(--line);
}
.mega-cats .mega-sheet { padding-top: 16px; padding-bottom: 14px; }
.mega-sports__toggle { display: none; }
.mega-account, .mega-cities { display: none; }
.mega-cats__slider { position: relative; width: 100%; display: flex; align-items: center; }
.mega-cats__nav {
  position: absolute; top: 10px; z-index: 2; width: 44px; height: 44px;
  border: 0; border-radius: 50%; background: var(--white); color: var(--text);
  cursor: pointer; display: none; place-items: center; flex-shrink: 0;
  box-shadow: 0 4px 14px rgba(var(--dark-rgb), 0.08);
}
.mega-cats__nav--prev { left: 0; }
.mega-cats__nav--next { right: 0; }
.mega-cats__nav.is-visible { display: grid; }
.mega-cats__nav:hover { box-shadow: 0 8px 20px rgba(var(--dark-rgb), 0.1); }
.mega-cats__nav:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.mega-cats__nav svg {
  width: 18px; height: 18px; stroke: currentColor; fill: none;
  stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round;
}
.mega-cats__viewport {
  flex: 1; min-width: 0; overflow-x: auto; overflow-y: hidden;
  scroll-behavior: smooth; scrollbar-width: none; -ms-overflow-style: none;
  -webkit-overflow-scrolling: touch; touch-action: pan-x pan-y; overscroll-behavior-x: contain;
}
.mega-cats__viewport::-webkit-scrollbar { display: none; }
.mega-cats__row {
  display: flex; width: max-content; align-items: flex-start; gap: 14px;
  margin: 0; padding: 6px 0 8px; list-style: none;
}
.mega-cats__row > li { flex: 0 0 80px; width: 80px; min-width: 80px; }
.mega-cat {
  display: grid; justify-items: center; align-content: start; gap: 6px;
  box-sizing: border-box; width: 100%; max-width: none; justify-self: center;
  min-width: 0; min-height: 72px; padding: 0;
  color: var(--text); text-decoration: none; text-align: center;
  font-size: 10px; font-weight: var(--fw-title); letter-spacing: -0.01em; line-height: 1.25;
}
.mega-cat:hover { color: var(--primary-dark); }
.mega-cat:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: var(--radius-control); }
.mega-cat__icon {
  width: 52px; height: 52px; flex: 0 0 auto;
  display: grid; place-items: center;
}
.mega-cat__icon img { width: 52px; height: 52px; object-fit: contain; display: block; }
.mega-cat__label { display: block; width: 100%; text-wrap: balance; }
.mega-sheet {
  width: 100%; max-width: var(--layout-max); margin-inline: auto;
  padding: 32px var(--layout-gutter) 18px;
}
.mega-sheet--links { container-type: inline-size; container-name: mega; }
.mega-grid {
  display: grid; grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
  gap: 16px 28px; align-items: start;
}
.mega-grid--cities {
  grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
}
@container mega (min-width: 860px) {
  .mega-grid--cities {
    grid-template-columns: 280px max-content minmax(0, 1fr);
  }
}
@container mega (min-width: 1080px) {
  .mega-grid--cities {
    grid-template-columns: 280px repeat(3, minmax(0, 1fr));
    gap: 16px 32px;
  }
}
.mega-col { min-width: 0; align-self: start; display: grid; gap: 14px; align-content: start; }
.mega-col h5 {
  margin: 0;
  font-size: 14px; font-weight: var(--fw-title); letter-spacing: 0.01em;
  text-transform: none; color: var(--muted);
}
.mega-col ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 2px; }
.mega-link {
  display: flex; align-items: center; gap: 8px;
  min-height: 44px; margin: 0 -12px; padding: 8px 12px;
  border-radius: var(--radius-control);
  color: var(--dark); text-decoration: none;
  font-size: 15px; font-weight: var(--fw-title); letter-spacing: -0.01em; line-height: 1.35;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.mega-link:hover { background: var(--light-bg); color: var(--primary-dark); }
.mega-link:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
@media (min-width: 768px) {
  .mega-grid > .mega-col:not(.mega-col__hero) { gap: 8px; }
  .mega-link { min-height: 37px; padding-block: 6px; }
}
.mega-cities-pack {
  display: grid; grid-template-columns: max-content max-content;
  column-gap: 2px; align-items: start; justify-content: start;
}
.mega-col--cities { width: max-content; max-width: 100%; justify-self: start; }
@container mega (min-width: 1080px) {
  .mega-col--cities { width: auto; min-width: 0; justify-self: stretch; }
}
.mega-cities-pack .mega-link {
  white-space: nowrap; margin-inline: 0; padding-inline: 8px 10px;
}
.mega-mark {
  width: 16px; height: 16px; flex: 0 0 auto;
  display: grid; place-items: center; color: var(--primary);
}
.mega-mark svg {
  width: 16px; height: 16px; stroke: currentColor; fill: none;
  stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round;
}
.mega-col__hero {
  align-self: stretch; position: relative; overflow: hidden;
  display: flex; flex-direction: column; align-items: flex-start; justify-content: flex-start; gap: 0;
  box-sizing: border-box; width: auto; max-width: none; min-height: 220px;
  padding: 22px 26px; border-radius: var(--card-radius);
  background: linear-gradient(120deg, var(--primary) 0%, #ff7a5c 55%, var(--primary-dark) 100%);
  box-shadow: var(--shadow);
  color: #fff;
}
.mega-col__hero::before,
.mega-col__hero::after {
  content: ""; position: absolute; border-radius: 50%; pointer-events: none;
}
.mega-col__hero::before {
  right: -48px; top: -56px; width: 160px; height: 160px;
  background: rgba(255, 255, 255, 0.12);
}
.mega-col__hero::after {
  left: -46px; bottom: -78px; width: 140px; height: 140px;
  background: rgba(0, 0, 0, 0.08);
}
.mega-kicker {
  position: relative; z-index: 1; margin: 0 0 6px;
  font-size: 15px; font-weight: var(--fw-title); letter-spacing: -0.01em;
  text-transform: none; color: rgba(255, 255, 255, 0.86);
}
.mega-col__hero h4 {
  position: relative; z-index: 1; margin: 0 0 12px;
  font-size: 22px; line-height: 1.15; font-weight: var(--fw-heading);
  letter-spacing: -0.035em; color: #fff;
}
.mega-col__hero p {
  position: relative; z-index: 1; margin: 0 0 14px;
  font-size: 15px; line-height: 1.65; font-weight: 500; color: rgba(255, 255, 255, 0.86);
}
.mega-col__hero a.cta {
  position: relative; z-index: 1; margin-top: auto;
  display: inline-flex; align-items: center; gap: 6px;
  min-height: 44px; padding: 0 16px; border-radius: 999px;
  background: #fff; color: var(--primary-dark);
  font-size: 15px; font-weight: var(--fw-title); text-decoration: none;
  transition: transform 0.18s ease, box-shadow 0.18s ease;
}
.mega-col__hero a.cta:hover { transform: translateY(-1px); box-shadow: 0 12px 26px rgba(0, 0, 0, 0.18); }
.mega-col__hero a.cta:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.mega-col__hero a.cta svg {
  width: 16px; height: 16px; stroke: currentColor; fill: none;
  stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round;
}
.mega-footer {
  background: var(--light-bg);
  border-top: 1px solid rgba(var(--primary-rgb), 0.14);
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
.mega-footer__row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px 20px; flex-wrap: wrap;
  padding-block: 8px 12px;
  font-size: 15px; color: var(--muted); font-weight: var(--fw-body);
}
.mega-footer__links { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.mega-footer a {
  display: inline-flex; align-items: center; min-height: 44px; padding: 0 12px;
  border-radius: 999px; color: var(--dark); text-decoration: none; font-weight: var(--fw-body);
}
.mega-footer a:hover { background: var(--white); color: var(--primary); }
.mega-footer a:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.portal-social { display: flex; align-items: center; gap: 4px; margin-top: 16px; }
.portal-social a {
  width: 44px; height: 44px; min-height: 44px; padding: 0;
  display: grid; place-items: center; border-radius: 50%; text-decoration: none;
}
.portal-social svg { width: 24px; height: 24px; }
.site-footer .portal-social a:hover { background: rgba(255, 255, 255, 0.08); }
.mega-footer .portal-social { margin-top: 0; flex: 0 0 auto; }
.mega-footer .portal-social a:hover { background: var(--white); color: inherit; }
@media (prefers-reduced-motion: reduce) {
  .mega-overlay, .mega-panel, .mega-sports__toggle svg, .mega-account__chevron, .mega-cities__toggle svg { transition: none; }
  .mega-cats__viewport { scroll-behavior: auto; }
}

.site-footer { background: var(--dark); color: #f2f2f2; padding: var(--layout-section-y) 0 28px; }
.site-footer__inner { max-width: var(--layout-max); margin: 0 auto; padding-inline: var(--layout-gutter); }
.site-footer__grid { display: grid; grid-template-columns: minmax(0, 1.4fr) repeat(3, minmax(0, 1fr)); gap: var(--layout-gap); padding-bottom: 40px; border-bottom: 1px solid rgba(255, 255, 255, 0.1); }
.site-footer__brand .logo { display: inline-flex; margin-bottom: 0; min-height: 0; }
.site-footer__logo { display: inline-flex; align-items: center; gap: 8px; margin-bottom: 14px; }
.site-footer__mark { display: block; width: 36px; height: 36px; flex: none; }
.site-footer__brand .logo__img { height: 30px; }
.site-footer__tagline { margin: 0; max-width: 280px; color: rgba(255, 255, 255, 0.58); font-size: 14px; line-height: 1.55; font-weight: 500; }
.site-footer__col h4 { margin: 0 0 16px; font-size: 13px; font-weight: var(--fw-title); letter-spacing: 0.06em; text-transform: uppercase; color: #fff; }
.site-footer__links { display: grid; gap: 10px; }
.site-footer__links a { color: rgba(255, 255, 255, 0.58); font-size: 14px; font-weight: var(--fw-ui); text-decoration: none; transition: color 0.2s ease; }
.site-footer__links a:hover { color: #fff; }
.site-footer__bottom { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding-top: 24px; color: rgba(255, 255, 255, 0.5); font-size: 13px; font-weight: var(--fw-ui); }
.site-footer__bottom a { color: rgba(255, 255, 255, 0.58); text-decoration: none; }
.site-footer__bottom a:hover { color: #fff; }

@media (max-width: 1000px) {
  .search-block--header { width: min(100%, 700px); }
}
@media (min-width: 768px) and (max-width: 999px) {
  body.is-search-docked .site-header__inner {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    row-gap: 8px;
  }
  body.is-search-docked .site-header__nav {
    grid-column: 2;
    grid-row: 1;
    justify-self: end;
  }
  body.is-search-docked .site-header__search {
    grid-column: 1 / -1;
    grid-row: 2;
    width: 100%;
  }
  body.is-search-docked .search-block--header,
  body.is-search-docked .search-block--header .search-shell { width: 100%; }
}
@media (max-width: 960px) {
  .mega-cats__nav { display: none !important; }
  .site-header__inner { padding: 20px var(--layout-gutter); column-gap: 10px; }
  .burger-btn__label { display: none; }
  .burger-btn { min-width: 0; width: 44px; padding: 0; }
  .mega-panel > .mega-sheet { padding-top: 22px; }
  .mega-cats { position: static; }
  .site-footer { padding-block: clamp(36px, 6vw, 44px) 24px; }
  .site-footer__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px; }
  .site-footer__brand { grid-column: 1 / -1; }
}
@media (max-width: 720px) {
  .search-block--header, .search-block--header .search-shell { width: 100%; }
}
@media (max-width: 767px) {
  .site-header__inner,
  body.is-search-docked .site-header__inner {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    padding-block: 16px;
  }
  .site-header__nav,
  body.is-search-docked .site-header__nav {
    grid-column: 2;
    grid-row: 1;
    justify-self: end;
  }
  .site-header__search,
  body.is-search-docked .site-header__search { display: none; }
  .mega-sports__toggle {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    width: 100%; min-height: 44px; margin: 0; padding: 0 4px;
    border: 0; border-radius: var(--radius-control); background: transparent;
    color: var(--dark); font: inherit; font-size: 15px; font-weight: var(--fw-title);
    letter-spacing: -0.01em; text-align: left; cursor: pointer;
  }
  .mega-sports__toggle:hover { color: var(--primary-dark); }
  .mega-sports__toggle:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .mega-sports__toggle svg {
    width: 18px; height: 18px; flex: 0 0 auto;
    stroke: currentColor; fill: none; stroke-width: var(--icon-stroke);
    stroke-linecap: round; stroke-linejoin: round;
    transform: rotate(90deg); transition: transform 0.2s ease;
  }
  .mega-cats.is-open .mega-sports__toggle svg { transform: rotate(-90deg); }
  .mega-cats__viewport { overflow: visible; }
  .mega-cats__row { display: none; width: auto; padding: 0; }
  .mega-cats.is-open .mega-cats__row {
    display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
    width: 100%; gap: 16px 12px; margin-top: 12px;
  }
  .mega-cats__row > li { flex: none; width: auto; min-width: 0; }
  .mega-cat { min-height: 44px; padding: 0 8px; }
  .mega-cat__icon, .mega-cat__icon img { width: 48px; height: 48px; }
  .mega-cities__list .mega-col { gap: 0; }
  .mega-cats.is-open .mega-sheet { padding-bottom: 18px; }
  .account-face { max-width: 44px; padding-right: 0; }
  .account-face__nick, .account-face .notice-mark { display: none; }
  .mega-account, .mega-cities { display: block; }
  .mega-col--cities, .mega-col--more { display: none; }
  .mega-account, .mega-cities {
    border-bottom: 1px solid var(--line); background: var(--white);
  }
  .mega-account .mega-sheet, .mega-cities .mega-sheet { padding-top: 8px; padding-bottom: 8px; }
  .mega-cities__toggle {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    width: 100%; min-height: 44px; margin: 0; padding: 0 4px;
    border: 0; border-radius: var(--radius-control); background: transparent;
    color: var(--dark); font: inherit; font-size: 15px; font-weight: var(--fw-title);
    letter-spacing: -0.01em; text-align: left; cursor: pointer;
  }
  .mega-cities__toggle:hover { color: var(--primary-dark); }
  .mega-cities__toggle:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .mega-cities__toggle svg {
    width: 18px; height: 18px; flex: 0 0 auto;
    stroke: currentColor; fill: none; stroke-width: var(--icon-stroke);
    stroke-linecap: round; stroke-linejoin: round;
    transform: rotate(90deg); transition: transform 0.2s ease;
  }
  .mega-cities.is-open .mega-cities__toggle svg { transform: rotate(-90deg); }
  .mega-cities__list { display: none; margin-top: 4px; }
  .mega-cities.is-open .mega-cities__list { display: block; }
  .mega-account__toggle {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    width: 100%; min-height: 44px; margin: 0; padding: 0 4px;
    border: 0; border-radius: var(--radius-control); background: transparent;
    color: var(--dark); font: inherit; font-size: 15px; font-weight: var(--fw-title);
    letter-spacing: -0.01em; text-align: left; cursor: pointer;
  }
  .mega-account__toggle:hover { color: var(--primary-dark); }
  .mega-account__toggle:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  .mega-account__who { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .mega-account__nick { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mega-account__chevron {
    width: 18px; height: 18px; flex: 0 0 auto;
    stroke: currentColor; fill: none; stroke-width: var(--icon-stroke);
    stroke-linecap: round; stroke-linejoin: round;
    transform: rotate(90deg); transition: transform 0.2s ease;
  }
  .mega-account.is-open .mega-account__chevron { transform: rotate(-90deg); }
  .mega-account__list { display: none; margin-top: 4px; }
  .mega-account.is-open .mega-account__list { display: grid; }
  .mega-account__list .account-menu__item { white-space: normal; }
  .mega-account__list .account-menu__label { min-width: 0; }
}
@media (max-width: 560px) {
  .mega-cats.is-open .mega-cats__row { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .mega-cat { padding-inline: 6px; }
}
@media (max-width: 360px) {
  .mega-cats.is-open .mega-cats__row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mega-cat { padding-inline: 8px; }
}
@media (max-width: 620px) {
  .search-block--header .search-field { padding-inline: 7px; }
  .logo__img, .site-header .logo__img { height: 22px; }
  .site-footer__brand .logo__img { height: 26px; }
  .site-footer__mark { width: 32px; height: 32px; }
  .mega-grid, .mega-grid--cities { grid-template-columns: 1fr; }
  .mega-footer__row { align-items: flex-start; }
  .mega-footer__links { display: grid; width: 100%; gap: 0; }
  .site-footer__grid { grid-template-columns: 1fr; }
  .site-footer__bottom { flex-direction: column; align-items: flex-start; }
}
@media (max-width: 480px) {
  .site-header__nav,
  body.is-search-docked .site-header__nav { gap: 0; }
  .account-face .user-avatar { width: 20px !important; height: 20px !important; }
}
@media (max-width: 359px) {
  .logo__img, .site-header .logo__img { height: 15px; }
  .site-footer__brand .logo__img { height: 26px; }
  .site-footer__mark { width: 32px; height: 32px; }
}
`;

function ChromeStyles() {
  return <style data-trenio-chrome dangerouslySetInnerHTML={{ __html: CHROME_CSS }} />;
}

export function Logo({ className }: { className?: string }) {
  const frame = { width: 594, height: 139, alt: "", decoding: "async" as const };
  return (
    <Link to="/" className={className ?? "logo"} aria-label="Я ищу тренера на trenio.by">
      <img {...frame} className="logo__img logo__img--color" src="/brand/trenio-by-light.svg" />
      <img {...frame} className="logo__img logo__img--on-dark" src="/brand/trenio-by-dark.svg" />
      <img
        {...frame}
        width={396}
        height={113}
        className="logo__img logo__img--knockout"
        src="/brand/trenio-wordmark-white.svg"
      />
    </Link>
  );
}

type AccountMenuTo =
  | "/account"
  | "/account/messages"
  | "/account/reviews"
  | "/account/bookings"
  | "/account/favorites"
  | "/account/settings"
  | "/join/trainer";
type AdminMenuTo =
  | "/admin"
  | "/admin/trainers"
  | "/admin/clubs"
  | "/admin/welcomes"
  | "/admin/reviews"
  | "/admin/blog"
  | "/admin/messages"
  | "/admin/bookings"
  | "/admin/accounts"
  | "/admin/finance"
  | "/admin/settings"
  | "/admin/site";
type MeMenuTo =
  | "/me"
  | "/me/messages"
  | "/me/reviews"
  | "/me/likes"
  | "/me/favorites"
  | "/me/profile"
  | "/me/clubs"
  | "/me/finance"
  | "/me/blog"
  | "/me/bookings"
  | "/me/settings";

type ClubDeskMenuTo =
  | "/me/clubs/$slug"
  | "/me/clubs/$slug/trainers"
  | "/me/clubs/$slug/finance"
  | "/admin/clubs/$slug"
  | "/admin/clubs/$slug/trainers"
  | "/admin/clubs/$slug/finance";

type HeaderMenuItem =
  | { id: string; label: string; icon: CabinetIcon; kind: "account"; to: AccountMenuTo }
  | { id: string; label: string; icon: CabinetIcon; kind: "admin"; to: AdminMenuTo }
  | { id: string; label: string; icon: CabinetIcon; kind: "me"; to: MeMenuTo }
  | { id: string; label: string; icon: CabinetIcon; kind: "club-desk"; to: ClubDeskMenuTo; params: { slug: string } };

const ACCOUNT_MENU: HeaderMenuItem[] = [
  { id: "profile", label: "Профиль", icon: "overview", kind: "account", to: "/account" },
  {
    id: "messages",
    label: "Мои сообщения",
    icon: "messages",
    kind: "account",
    to: "/account/messages",
  },
  { id: "reviews", label: "Мои отзывы", icon: "reviews", kind: "account", to: "/account/reviews" },
  {
    id: "bookings",
    label: "Мои записи",
    icon: "bookings",
    kind: "account",
    to: "/account/bookings",
  },
  {
    id: "favorites",
    label: "Избранное",
    icon: "favorites",
    kind: "account",
    to: "/account/favorites",
  },
  { id: "settings", label: "Настройки", icon: "profile", kind: "account", to: "/account/settings" },
  { id: "join", label: "Стать тренером", icon: "join", kind: "account", to: "/join/trainer" },
];

const TRAINER_MENU: HeaderMenuItem[] = [
  { id: "overview", label: "Панель и статистика", icon: "overview", kind: "me", to: "/me" },
  { id: "profile", label: "Моя страница", icon: "trainers", kind: "me", to: "/me/profile" },
  { id: "clubs", label: "Мои клубы", icon: "accounts", kind: "me", to: "/me/clubs" },
  { id: "messages", label: "Мои сообщения", icon: "messages", kind: "me", to: "/me/messages" },
  { id: "bookings", label: "Мои записи", icon: "bookings", kind: "me", to: "/me/bookings" },
  { id: "blog", label: "Мои статьи", icon: "blog", kind: "me", to: "/me/blog" },
  { id: "reviews", label: "Мои отзывы", icon: "reviews", kind: "me", to: "/me/reviews" },
  { id: "likes", label: "Мои лайкосы", icon: "likes", kind: "me", to: "/me/likes" },
  { id: "favorites", label: "Избранное", icon: "favorites", kind: "me", to: "/me/favorites" },
  { id: "settings", label: "Настройки", icon: "profile", kind: "me", to: "/me/settings" },
];

const ADMIN_MENU: HeaderMenuItem[] = [
  { id: "overview", label: "Обзор", icon: "overview", kind: "admin", to: "/admin" },
  { id: "trainers", label: "Тренеры", icon: "trainers", kind: "admin", to: "/admin/trainers" },
  { id: "clubs", label: "Клубы", icon: "accounts", kind: "admin", to: "/admin/clubs" },
  { id: "welcomes", label: "Заявки", icon: "contacts", kind: "admin", to: "/admin/welcomes" },
  { id: "reviews", label: "Отзывы", icon: "reviews", kind: "admin", to: "/admin/reviews" },
  { id: "blog", label: "Статьи", icon: "blog", kind: "admin", to: "/admin/blog" },
  { id: "messages", label: "Сообщения", icon: "messages", kind: "admin", to: "/admin/messages" },
  { id: "bookings", label: "Мои записи", icon: "bookings", kind: "admin", to: "/admin/bookings" },
  { id: "accounts", label: "Аккаунты", icon: "accounts", kind: "admin", to: "/admin/accounts" },
  { id: "settings", label: "Настройки", icon: "profile", kind: "admin", to: "/admin/settings" },
  { id: "site", label: "Сайт", icon: "site", kind: "admin", to: "/admin/site" },
];

function withoutMine(label: string) {
  const next = label.replace(/^(Мой|Мои|Моя)\s+/u, "");
  return next.charAt(0).toLocaleUpperCase("ru") + next.slice(1);
}

function headerMenuFor(roles: UserRole[], ownedSlugs: string[], trainingClubs: boolean): HeaderMenuItem[] {
  if (isStaff(roles)) return ADMIN_MENU;
  if (hasAnyRole(roles, ["trainer", "club"])) {
    const clubOnly = hasAnyRole(roles, ["club"]) && !hasAnyRole(roles, ["trainer"]);
    return trainerMenu(ownedSlugs)
      .filter((item) => {
        if (item.id === "clubs") return hasAnyRole(roles, ["club"]) || trainingClubs;
        if (item.id === "blog") return hasAnyRole(roles, ["trainer", "club"]);
        return true;
      })
      .map((item) => (clubOnly ? { ...item, label: withoutMine(item.label) } : item));
  }
  return ACCOUNT_MENU;
}

/** While the clubs section is open, the site menu lists every club, the same way the sidebar does. */
function clubDeskMenu(
  items: HeaderMenuItem[],
  pathname: string,
  staff: boolean,
  clubs: Array<{ slug: string; name: string; city: string; address: string }>,
): HeaderMenuItem[] {
  const root = staff ? "/admin/clubs" : "/me/clubs";
  if (pathname !== root && !pathname.startsWith(`${root}/`)) return items;
  if (clubs.length === 0) return items;
  const desk: HeaderMenuItem[] = clubs.map((club) => {
    const face = clubOpenFace(club);
    return {
      id: `club-${club.slug}`,
      label: [face.name, face.place].filter(Boolean).join(", "),
      icon: "edit",
      kind: "club-desk",
      to: staff ? "/admin/clubs/$slug" : "/me/clubs/$slug",
      params: { slug: club.slug },
    };
  });
  const index = items.findIndex((item) => item.id === "clubs");
  if (index < 0) return [...desk, ...items];
  return [...items.slice(0, index + 1), ...desk, ...items.slice(index + 1)];
}

function trainerMenu(ownedSlugs: string[]) {
  const hasCard = ownedSlugs.length > 0;
  return TRAINER_MENU.filter((item) => hasCard || item.id !== "profile");
}

function MenuCount({ count, hot, full }: { count?: number; hot?: boolean; full?: boolean }) {
  if (typeof count !== "number") return null;
  const brand = (hot ?? true) && count > 0;
  const text = full || count <= 99 ? count : "99+";
  return <span className={`account-menu__count${brand ? " is-hot" : ""}`}>{text}</span>;
}

function menuCounts(
  roles: UserRole[],
  own: number,
  inbox: number,
  favorites: number | undefined,
  staff: {
    welcomesOpen?: number;
    draftsOpen?: number;
    publishedCount?: number;
    unclearCount?: number;
    declinedCount?: number;
    reviewsPending?: number;
    blogPending?: number;
  },
  trainer: { reviews?: number; likes?: number },
  account: { reviews?: number },
): Record<string, number | undefined> {
  const messages = own + inbox;
  if (isStaff(roles))
    return {
      messages,
      welcomes: staff.welcomesOpen,
      drafts: staff.draftsOpen,
      active: staff.publishedCount,
      unclear: staff.unclearCount,
      declined: staff.declinedCount,
      reviews: staff.reviewsPending,
      blog: staff.blogPending,
    };
  if (hasAnyRole(roles, ["trainer", "club"]))
    return { messages, reviews: trainer.reviews, likes: trainer.likes, favorites };
  return { messages, reviews: account.reviews, bookings: 0, favorites };
}

function HeaderMenuLink({
  item,
  count,
  current,
  onNavigate,
}: {
  item: HeaderMenuItem;
  count?: number;
  current?: boolean;
  onNavigate: () => void;
}) {
  const props = {
    className: current ? "account-menu__item is-current" : "account-menu__item",
    onClick: onNavigate,
    "aria-current": current ? ("page" as const) : undefined,
  };
  const hot = item.id === "messages";
  const body = (
    <>
      <CabinetMark icon={item.icon} />
      <span className="account-menu__label">{item.label}</span>
      <MenuCount
        count={count}
        hot={hot}
        full={item.id === "drafts" || item.id === "active" || item.id === "declined"}
      />
    </>
  );
  if (item.kind === "club-desk") {
    const exact = item.to === "/me/clubs/$slug" || item.to === "/admin/clubs/$slug";
    return (
      <Link
        to={item.to}
        params={item.params}
        activeOptions={exact ? { exact: true } : undefined}
        {...props}
      >
        {body}
      </Link>
    );
  }
  if (item.kind === "me") {
    return (
      <Link to={item.to} activeOptions={item.to === "/me" ? { exact: true } : undefined} {...props}>
        {body}
      </Link>
    );
  }
  if (item.kind === "admin") {
    return (
      <Link to={item.to} {...props}>
        {body}
      </Link>
    );
  }
  return (
    <Link to={item.to} {...props}>
      {body}
    </Link>
  );
}

function useStaffMenuCounts(enabled: boolean) {
  const shell = useServerFn(getAdminShellFn);
  const shellRef = useRef(shell);
  shellRef.current = shell;
  const [counts, setCounts] = useState<{
    welcomesOpen?: number;
    draftsOpen?: number;
    publishedCount?: number;
    unclearCount?: number;
    declinedCount?: number;
    reviewsPending?: number;
    blogPending?: number;
  }>({});

  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    const tick = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const next = await shellRef.current();
        if (!stop)
          setCounts({
            welcomesOpen: next.welcomesOpen,
            draftsOpen: next.draftsOpen,
            publishedCount: next.publishedCount,
            unclearCount: next.unclearCount,
            declinedCount: next.declinedCount,
            reviewsPending: next.reviewsPending,
            blogPending: next.blogPending,
          });
      } catch {
        /* the live pull keeps the last counters */
      }
    };
    void tick();
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled]);

  return enabled ? counts : {};
}

function useTrainerMenuCounts(enabled: boolean, refresh: boolean) {
  const load = useServerFn(getTrainerMenuCountsFn);
  const loadRef = useRef(load);
  loadRef.current = load;
  const [counts, setCounts] = useState<{ reviews?: number; likes?: number }>({});

  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    const tick = async () => {
      try {
        const next = await loadRef.current();
        if (!stop) setCounts(next);
      } catch {
        /* keep the last count */
      }
    };
    void tick();
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, refresh]);

  return enabled ? counts : {};
}

function useAccountMenuCounts(enabled: boolean, refresh: boolean) {
  const load = useServerFn(getAccountMenuCountsFn);
  const loadRef = useRef(load);
  loadRef.current = load;
  const [counts, setCounts] = useState<{ reviews?: number }>({});

  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    const tick = async () => {
      try {
        const next = await loadRef.current();
        if (!stop) setCounts(next);
      } catch {
        /* keep the last count */
      }
    };
    void tick();
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, refresh]);

  return enabled ? counts : {};
}
function useBrowseLoginSearch(): { redirect?: string; browse: "1" } {
  const here = useRouterState({
    select: (state) => `${state.location.pathname}${state.location.searchStr}`,
  });
  const redirect = safeReturnPath(here);
  return redirect ? { redirect, browse: "1" } : { browse: "1" };
}

function useCabinetMenuCounts() {
  const live = useCabinetLive();
  if (!live) return { trainer: null, account: null, staff: null };
  return {
    trainer: { reviews: live.trainerReviews, likes: live.trainerLikes },
    account: { reviews: live.accountReviews },
    staff: live.staff,
  };
}

function personalNotice(roles: readonly UserRole[] | undefined, total: number) {
  return Boolean(roles && total > 0 && !isStaff(roles));
}

function NoticeMark({ labelled = false }: { labelled?: boolean }) {
  return (
    <span
      className="notice-mark"
      aria-hidden={labelled ? undefined : true}
      aria-label={labelled ? "Есть оповещения" : undefined}
    >
      !
    </span>
  );
}

function AccountButton() {
  const { user } = useRouteContext({ from: "__root__" });
  const loginSearch = useBrowseLoginSearch();
  const messaging = useMessaging();
  const face = useLiveAvatar(user?.id, user?.avatarPath);

  if (!user) {
    return (
      <Link
        to="/auth/login"
        search={loginSearch}
        className="icon-btn"
        aria-label="Войти"
        title="Войти"
      >
        <svg viewBox="0 0 24 24">
          <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
          <path d="M10 17l5-5-5-5" />
          <path d="M15 12H3" />
        </svg>
      </Link>
    );
  }

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
  const cabinet = getCabinetPath(user.roles);
  return (
    <Link
      to={cabinet}
      activeOptions={{ exact: true }}
      className="account-face"
      aria-label={name ? `${name}, кабинет` : "Кабинет"}
      title={user.nick || name || "Кабинет"}
    >
      <UserAvatar name={name} src={face} size={28} />
      {user.nick ? <span className="account-face__nick">{user.nick}</span> : null}
      {personalNotice(user.roles, messaging.total) ? <NoticeMark labelled /> : null}
    </Link>
  );
}

const MEGA_CATEGORIES = listPublishedSportCategories();

function MegaCategoryRail({ open, onClose }: { open: boolean; onClose: () => void }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  useEffect(() => {
    const el = trackRef.current;
    if (!el || !open) return;
    const update = () => {
      setCanPrev(el.scrollLeft > 4);
      setCanNext(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
    };
    const frame = window.requestAnimationFrame(update);
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.cancelAnimationFrame(frame);
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [open]);

  const scrollByDir = (dir: number) => {
    const el = trackRef.current;
    if (!el) return;
    const amount = Math.max(220, el.clientWidth * 0.55);
    el.scrollBy({ left: dir * amount, behavior: "smooth" });
  };

  return (
    <div className="mega-cats__slider">
      <button
        className={`mega-cats__nav mega-cats__nav--prev${canPrev ? " is-visible" : ""}`}
        type="button"
        aria-label="Назад"
        hidden={!canPrev}
        onClick={() => scrollByDir(-1)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14 6l-6 6 6 6" />
        </svg>
      </button>
      <div className="mega-cats__viewport" ref={trackRef}>
        <ul className="mega-cats__row" id="mega-sports">
          {MEGA_CATEGORIES.map((category) => (
            <li key={category.slug}>
              <Link
                className="mega-cat"
                to="/categories/$slug"
                params={{ slug: category.slug }}
                onClick={onClose}
              >
                <span className="mega-cat__icon" aria-hidden="true">
                  {category.featuredImage ? (
                    <img src={category.featuredImage} alt="" width={52} height={52} />
                  ) : null}
                </span>
                <span className="mega-cat__label">{category.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <button
        className={`mega-cats__nav mega-cats__nav--next${canNext ? " is-visible" : ""}`}
        type="button"
        aria-label="Вперёд"
        hidden={!canNext}
        onClick={() => scrollByDir(1)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M10 6l6 6-6 6" />
        </svg>
      </button>
    </div>
  );
}

const [MENU_CITY_FIRST, MENU_CITY_SECOND] = menuTopCityColumns();

function MegaCityLinks({ cities, onClose }: { cities: CityCatalogPage[]; onClose: () => void }) {
  return (
    <ul>
      {cities.map((city) => (
        <li key={city.slug}>
          <Link
            className="mega-link"
            to="/city/$slug"
            params={{ slug: city.slug }}
            onClick={onClose}
          >
            <span className="mega-mark">
              <MegaPin />
            </span>
            <span>{city.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function MegaAccount({ menuOpen, onClose }: { menuOpen: boolean; onClose: () => void }) {
  const { user, favoriteKeys } = useRouteContext({ from: "__root__" });
  const staffCounts = useStaffMenuCounts(Boolean(user && isStaff(user.roles)));
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const logout = useAuthServerFn(logoutFn);
  const messaging = useMessaging();
  const cabinetCounts = useCabinetMenuCounts();
  const trainerCounts = useTrainerMenuCounts(
    Boolean(user && hasAnyRole(user.roles, ["trainer", "club"])),
    open,
  );
  const accountCounts = useAccountMenuCounts(
    Boolean(user && !isStaff(user.roles) && !hasAnyRole(user.roles, ["trainer", "club"])),
    open,
  );
  const favorites = useOptionalFavorites();
  const face = useLiveAvatar(user?.id, user?.avatarPath);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const staff = isStaff(user?.roles ?? []);
  const clubsRoot = staff ? "/admin/clubs" : "/me/clubs";
  const clubsOpen = pathname === clubsRoot || pathname.startsWith(`${clubsRoot}/`);
  const [clubMenu, setClubMenu] = useState<Array<{ slug: string; name: string; city: string; address: string }>>([]);
  const [trainingClubs, setTrainingClubs] = useState(false);
  useEffect(() => {
    if (!menuOpen) setOpen(false);
  }, [menuOpen]);
  useEffect(() => {
    if (!clubsOpen) {
      setClubMenu([]);
      return;
    }
    let live = true;
    const load = staff ? listAdminClubsFn() : listOwnClubsFn();
    void load.then((clubs) => {
      if (!live) return;
      setClubMenu(clubs.map((club) => ({ slug: club.slug, name: club.name, city: club.city, address: club.address })));
    });
    return () => {
      live = false;
    };
  }, [clubsOpen, staff]);
  useEffect(() => {
    if (!user || staff || !hasAnyRole(user.roles, ["trainer"])) {
      setTrainingClubs(false);
      return;
    }
    let live = true;
    void listOwnTrainingClubsFn().then((clubs) => {
      if (live) setTrainingClubs(clubs.length > 0);
    });
    return () => {
      live = false;
    };
  }, [staff, user]);
  if (!user) return null;

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
  const label = user.nick || name || "Кабинет";
  const items = clubDeskMenu(headerMenuFor(user.roles, messaging.ownedSlugs, trainingClubs), pathname, staff, clubMenu);
  const openClubSlug = clubSlugFromPath(pathname, staff ? "/admin/clubs" : "/me/clubs");
  const counts = menuCounts(
    user.roles,
    messaging.own,
    messaging.inbox,
    favoriteBadgeCount(favorites, favoriteKeys),
    cabinetCounts.staff ?? staffCounts,
    cabinetCounts.trainer ?? trainerCounts,
    cabinetCounts.account ?? accountCounts,
  );

  return (
    <div className={`mega-account${open ? " is-open" : ""}`}>
      <div className="mega-sheet">
        <button
          type="button"
          className="mega-account__toggle"
          aria-expanded={open}
          aria-controls="mega-account"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="mega-account__who">
            <UserAvatar name={name} src={face} size={32} />
            <span className="mega-account__nick">{label}</span>
            {personalNotice(user.roles, messaging.total) ? <NoticeMark labelled /> : null}
          </span>
          <svg className="mega-account__chevron" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10 6l6 6-6 6" />
          </svg>
        </button>
        <div className="mega-account__list" id="mega-account">
          {items.map((item) => (
            <HeaderMenuLink
              key={item.id}
              item={item}
              count={counts[item.id]}
              current={item.kind === "club-desk" && item.params.slug === openClubSlug}
              onNavigate={onClose}
            />
          ))}
          <div className="account-menu__rule" />
          <button
            type="button"
            className="account-menu__item account-menu__logout"
            disabled={pending}
            onClick={() => {
              setPending(true);
              void logoutWithShell(() => logout())
                .then(() => {
                  window.location.href = "/";
                })
                .finally(() => setPending(false));
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
              <path d="M14 6l-6 6 6 6" />
              <path d="M8 12h7" />
            </svg>
            {pending ? "Выход…" : "Выйти"}
          </button>
        </div>
      </div>
    </div>
  );
}

function MegaPin() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21s7-5.2 7-12a7 7 0 0 0-14 0c0 6.8 7 12 7 12z" />
      <circle cx="12" cy="9" r="2.4" />
    </svg>
  );
}

function MegaMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useRouteContext({ from: "__root__" });
  const loginSearch = useBrowseLoginSearch();
  const [sportsOpen, setSportsOpen] = useState(false);
  const [citiesOpen, setCitiesOpen] = useState(false);
  useEffect(() => {
    if (!open) {
      setSportsOpen(false);
      setCitiesOpen(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  return (
    <div
      className={`mega-panel${open ? " is-open" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Меню"
      aria-hidden={!open}
      inert={!open}
    >
      <MegaAccount menuOpen={open} onClose={onClose} />
      <div className={`mega-cats${sportsOpen ? " is-open" : ""}`}>
        <div className="mega-sheet">
          <button
            type="button"
            className="mega-sports__toggle"
            aria-expanded={sportsOpen}
            aria-controls="mega-sports"
            onClick={() => setSportsOpen((value) => !value)}
          >
            Выбрать спорт
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M10 6l6 6-6 6" />
            </svg>
          </button>
          <MegaCategoryRail open={open} onClose={onClose} />
        </div>
      </div>
      <div className={`mega-cities${citiesOpen ? " is-open" : ""}`}>
        <div className="mega-sheet">
          <button
            type="button"
            className="mega-cities__toggle"
            aria-expanded={citiesOpen}
            aria-controls="mega-cities-list"
            onClick={() => setCitiesOpen((value) => !value)}
          >
            Города
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M10 6l6 6-6 6" />
            </svg>
          </button>
          <div className="mega-cities__list" id="mega-cities-list">
            <div className="mega-col">
              <MegaCityLinks cities={MENU_CITY_FIRST} onClose={onClose} />
              <MegaCityLinks cities={MENU_CITY_SECOND} onClose={onClose} />
            </div>
          </div>
        </div>
      </div>
      <div className="mega-sheet mega-sheet--links">
        <div className="mega-grid mega-grid--cities">
          <div className="mega-col mega-col__hero">
            <span className="mega-kicker">Для тренеров</span>
            <h4>Стать тренером на trenio.by</h4>
            <p>{TRAINER_INVITE_LINE}</p>
            <Link to="/join/trainer" className="cta" onClick={onClose}>
              Стать тренером
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M10 6l6 6-6 6" />
              </svg>
            </Link>
          </div>
          <div className="mega-col mega-col--cities">
            <h5>Города</h5>
            <div className="mega-cities-pack">
              <MegaCityLinks cities={MENU_CITY_FIRST} onClose={onClose} />
              <MegaCityLinks cities={MENU_CITY_SECOND} onClose={onClose} />
            </div>
          </div>
          <div className="mega-col">
            <h5>Клиентам</h5>
            <ul>
              <li>
                <Link className="mega-link mega-link--text" to="/" onClick={onClose}>
                  Найти тренера
                </Link>
              </li>
              <li>
                <Link className="mega-link mega-link--text" to="/categories" onClick={onClose}>
                  Категории спорта
                </Link>
              </li>
              <li>
                <Link
                  className="mega-link mega-link--text"
                  to="/map"
                  search={{ sports: undefined, city: undefined }}
                  onClick={onClose}
                >
                  Тренеры на карте
                </Link>
              </li>
              <li>
                <Link className="mega-link mega-link--text" to="/blog" onClick={onClose}>
                  Блог
                </Link>
              </li>
              {user ? null : (
                <>
                  <li>
                    <Link
                      className="mega-link mega-link--text"
                      to="/auth/signup"
                      search={loginSearch}
                      onClick={onClose}
                    >
                      Создать аккаунт
                    </Link>
                  </li>
                  <li>
                    <Link
                      className="mega-link mega-link--text"
                      to="/auth/login"
                      search={loginSearch}
                      onClick={onClose}
                    >
                      Войти
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>
          {/* Clubs stay out until the catalog is live.
          <div className="mega-col">
            <h5>Клубам</h5>
            <ul>
              <li>
                <Link className="mega-link mega-link--text" to="/clubs" onClick={onClose}>
                  Клубы и секции
                </Link>
              </li>
              <li>
                <Link className="mega-link mega-link--text" to="/join/club" onClick={onClose}>
                  Добавить клуб
                </Link>
              </li>
            </ul>
          </div>
          */}
          <div className="mega-col">
            <h5>Тренерам</h5>
            <ul>
              <li>
                <Link
                  className="mega-link mega-link--text"
                  to="/me"
                  activeOptions={{ exact: true }}
                  onClick={onClose}
                >
                  Кабинет тренера
                </Link>
              </li>
              <li>
                <Link className="mega-link mega-link--text" to="/join/trainer" onClick={onClose}>
                  Оставить Instagram
                </Link>
              </li>
              <li>
                <Link className="mega-link mega-link--text" to="/join/account" onClick={onClose}>
                  Создать профиль тренера
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </div>
      <div className="mega-footer">
        <div className="mega-sheet mega-footer__row">
          <div className="mega-footer__links">
            <Link to="/about" onClick={onClose}>
              О сервисе
            </Link>
            <Link to="/contacts" onClick={onClose}>
              Контакты
            </Link>
            <Link to="/offer" onClick={onClose}>
              Договор оферты
            </Link>
            <Link to="/privacy" onClick={onClose}>
              Политика конфиденциальности
            </Link>
          </div>
          <PortalSocial onClose={onClose} />
          <span>© 2026 trenio.by</span>
        </div>
      </div>
    </div>
  );
}

export function PortalSocial({ onClose }: { onClose?: () => void }) {
  return (
    <div className="portal-social">
      <a
        href={PORTAL_TELEGRAM_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Telegram"
        title="Telegram"
        onClick={onClose}
      >
        <TelegramIcon />
      </a>
      <a
        href={SITE_INSTAGRAM_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Instagram"
        title="Instagram"
        onClick={onClose}
      >
        <InstagramIcon />
      </a>
      <a
        href={SITE_THREADS_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Threads"
        title="Threads"
        onClick={onClose}
      >
        <ThreadsIcon />
      </a>
    </div>
  );
}

function MessageCount() {
  const { user } = useRouteContext({ from: "__root__" });
  const messaging = useMessaging();
  const path = useRouterState({ select: (state) => state.location.pathname });
  if (!user) return null;
  const count = messaging.total;
  const className = `icon-btn${count > 0 ? " favorite-count message-count has-items" : ""}`;
  const label = count > 0 ? `Сообщения, ${count}` : "Сообщения";
  const mark = (
    <>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={MESSAGE_ENVELOPE} />
      </svg>
      {count > 0 ? <span className="favorite-count__n">{count > 99 ? "99+" : count}</span> : null}
    </>
  );
  const current = (href: string) => (path === href || path.startsWith(`${href}/`) ? ("page" as const) : undefined);
  if (isStaff(user.roles)) {
    return (
      <Link to="/admin/messages" className={className} aria-label={label} title="Сообщения" aria-current={current("/admin/messages")}>
        {mark}
      </Link>
    );
  }
  if (hasAnyRole(user.roles, ["trainer", "club"])) {
    return (
      <Link to="/me/messages" className={className} aria-label={label} title="Сообщения" aria-current={current("/me/messages")}>
        {mark}
      </Link>
    );
  }
  return (
    <Link to="/account/messages" className={className} aria-label={label} title="Сообщения" aria-current={current("/account/messages")}>
      {mark}
    </Link>
  );
}

function MapLink() {
  const onMap = useRouterState({ select: (state) => state.location.pathname === "/map" });
  return (
    <Link
      to="/map"
      search={{ sports: undefined, city: undefined }}
      className="icon-btn"
      aria-label="Карта тренеров"
      title="Карта тренеров"
      aria-current={onMap ? "page" : undefined}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 21s7-5.2 7-12a7 7 0 0 0-14 0c0 6.8 7 12 7 12z" />
        <circle cx="12" cy="9" r="2.4" />
      </svg>
    </Link>
  );
}

export function SiteHeader({ middleSlot, tone }: { middleSlot?: ReactNode; tone?: "dark" }) {
  const { user } = useRouteContext({ from: "__root__" });
  const messaging = useMessaging();
  const noticed = personalNotice(user?.roles, messaging.total);
  const [menuOpen, setMenuOpen] = useState(false);
  const close = () => setMenuOpen(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    let frame = 0;
    let docked = document.body.classList.contains("is-search-docked");
    const measure = () => {
      frame = 0;
      const sentinel = document.getElementById("search-dock-sentinel");
      const y = window.scrollY;
      if (sentinel) {
        const top = sentinel.getBoundingClientRect().top;
        docked = docked ? top < 128 : top < 72;
      } else {
        docked = docked ? y > 48 : y > 96;
      }
      el.classList.toggle("is-scrolled", y > 8);
      document.body.classList.toggle("is-search-docked", docked);
      const height = Math.ceil(el.getBoundingClientRect().height);
      if (el.style.getPropertyValue("--header-h") !== `${height}px`) {
        el.style.setProperty("--header-h", `${height}px`);
        document.documentElement.style.setProperty("--header-h", `${height}px`);
      }
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
      if (!document.getElementById("search-dock-sentinel"))
        document.body.classList.remove("is-search-docked");
    };
  }, []);

  return (
    <>
      <ChromeStyles />
      <div
        className={`mega-overlay${menuOpen ? " is-open" : ""}`}
        onClick={close}
        aria-hidden={!menuOpen}
      />
      <header
        className={`site-header${tone === "dark" ? " is-on-dark" : ""}${menuOpen ? " is-menu-open" : ""}`}
        id="site-header"
        ref={headerRef}
      >
        <InstallBanner />
        <MessagePush />
        <div className="site-header__inner">
          <Logo />
          <div className="site-header__search">
            {middleSlot ?? <CatalogSearchForm variant="header" />}
          </div>
          <nav className="site-header__nav" aria-label="Основное меню">
            <MapLink />
            <MessageCount />
            <HeaderBell />
            <AccountButton />
            <button
              ref={btnRef}
              type="button"
              className="icon-btn burger-btn"
              aria-expanded={menuOpen}
              aria-haspopup="dialog"
              aria-label={noticed ? "Открыть меню, есть оповещения" : "Открыть меню"}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <span className="burger-btn__bars" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              {noticed ? <NoticeMark /> : null}
            </button>
          </nav>
        </div>
        <MegaMenu open={menuOpen} onClose={close} />
      </header>
    </>
  );
}

export function SiteFooter() {
  return (
    <>
      <ChromeStyles />
      <footer className="site-footer">
        <div className="site-footer__inner">
          <div className="site-footer__grid">
            <div className="site-footer__brand">
              <div className="site-footer__logo">
                <img className="site-footer__mark" src="/brand/trenio-mark-circle.svg" alt="" width={36} height={36} />
                <Logo />
              </div>
              <p className="site-footer__tagline">
                Поиск тренеров, клубов и спортивных занятий в Беларуси — индивидуально и в группе.
              </p>
              <PortalSocial />
            </div>
            <div className="site-footer__col">
              <h4>Поиск</h4>
              <div className="site-footer__links">
                <Link to="/">Тренеры</Link>
                <Link to="/clubs">Клубы и секции</Link>
                <Link to="/map" search={{ sports: undefined, city: undefined }}>
                  На карте
                </Link>
                <Link to="/categories">Категории</Link>
                <Link to="/blog">Блог</Link>
              </div>
            </div>
            <div className="site-footer__col">
              <h4>Размещение</h4>
              <div className="site-footer__links">
                <Link to="/join/trainer">Стать тренером</Link>
                <Link to="/join/club">Добавить клуб</Link>
                <Link to="/pricing">Тарифы клубам</Link>
                <Link to="/me" activeOptions={{ exact: true }}>
                  Кабинет
                </Link>
              </div>
            </div>
            <div className="site-footer__col">
              <h4>Компания</h4>
              <div className="site-footer__links">
                <Link to="/about">О сервисе</Link>
                <Link to="/contacts">Контакты</Link>
                <Link to="/offer">Договор оферты</Link>
                <Link to="/privacy">Политика конфиденциальности</Link>
              </div>
            </div>
          </div>
          <div className="site-footer__bottom">
            <span>© 2026 trenio.by</span>
            <a href={`mailto:${SITE_EMAIL}`}>{SITE_EMAIL}</a>
          </div>
        </div>
      </footer>
    </>
  );
}
