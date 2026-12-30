import { createFileRoute, Outlet, redirect, useRouteContext, useRouterState } from "@tanstack/react-router";
import { useState } from "react";

import { CabinetShell, type CabinetIcon, type MeSectionPath } from "@/components/cabinet";
import { useCabinetLive } from "@/components/cabinet-live";
import { favoriteBadgeCount, useOptionalFavorites } from "@/components/favorites-store";
import { useMessaging } from "@/components/messages/messages-live";
import { TRAINER_PROFILE_SECTIONS } from "@/components/trainer-card-fields";
import { logoutFn } from "@/lib/auth/functions";
import { logoutWithShell } from "@/lib/native/shell";
import { useLiveAvatar } from "@/lib/auth/live-avatar";
import { loginReturn } from "@/lib/auth/return-path";
import { deniedCabinetTarget, hasAnyRole, ROLE_LABELS } from "@/lib/auth/roles";
import { clubMenuPages } from "@/lib/clubs/workspace";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import { getUserCabinetFn } from "@/lib/cabinet";
import { listOwnClubsFn } from "@/lib/clubs/functions";
import { listClubOwnedTrainersFn } from "@/lib/clubs/owned-trainers";
import { splitTrainerName } from "@/lib/catalog/trainer-name";
import { listOwnTrainingClubsFn } from "@/lib/clubs/trainers";
import { listOwnClubMenuCountsFn } from "@/lib/clubs/pulse";
import { listOwnClubReviewsFn, listOwnWrittenClubReviewsFn } from "@/lib/clubs/reviews";
import { listTrainerPricesFn } from "@/lib/catalog/trainer-price";
import { getOwnTrainerProfileFn } from "@/lib/catalog/trainer-own";
import {
  listOwnTrainerReviewsFn,
  listTrainerRatingSummariesFn,
} from "@/lib/catalog/trainer-reviews";
import { getOwnTrainerViewStatsFn } from "@/lib/catalog/trainer-views";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const ME_PAGE_SECTIONS = [
  { id: "trainer-name", label: "Имя и заголовок" },
  { id: "trainer-page-status", label: "Статус" },
  { id: "trainer-contact-block", label: "Контакты" },
  ...TRAINER_PROFILE_SECTIONS.filter((section) => section.id !== "trainer-contacts"),
];

const SECTIONS: Array<{
  id: string;
  label: string;
  icon: CabinetIcon;
  to: MeSectionPath;
  sections?: typeof ME_PAGE_SECTIONS;
  sectionsMobile?: boolean;
}> = [
  { id: "overview", label: "Панель и статистика", icon: "overview", to: "/me" },
  {
    id: "profile",
    label: "Моя страница",
    icon: "edit",
    to: "/me/profile",
    sections: ME_PAGE_SECTIONS,
    sectionsMobile: false,
  },
  { id: "clubs", label: "Мои клубы", icon: "accounts", to: "/me/clubs" },
  { id: "trainers", label: "Мои тренеры", icon: "accounts", to: "/me/trainers" },
  { id: "messages", label: "Мои сообщения", icon: "messages", to: "/me/messages" },
  { id: "bookings", label: "Мои записи", icon: "bookings", to: "/me/bookings" },
  { id: "blog", label: "Мои статьи", icon: "blog", to: "/me/blog" },
  { id: "reviews", label: "Мои отзывы", icon: "reviews", to: "/me/reviews" },
  { id: "likes", label: "Мои лайкосы", icon: "likes", to: "/me/likes" },
  { id: "favorites", label: "Избранное", icon: "favorites", to: "/me/favorites" },
  { id: "settings", label: "Настройки", icon: "profile", to: "/me/settings" },
];

export const Route = createFileRoute("/me")({
  beforeLoad: ({ context, location }) => {
    if (!context.user) {
      const next = loginReturn(location.pathname, location.searchStr, "/me");
      throw redirect({ to: "/auth/login", search: { redirect: next } });
    }
    const away = deniedCabinetTarget("me", context.user.roles);
    if (away) throw redirect({ href: away });
  },
  head: () => ({
    meta: [{ title: "Личный кабинет — Я ищу тренера на trenio.by" }, NOINDEX_FOLLOW],
  }),
  loader: async ({ context }) => {
    const isTrainer = Boolean(context.user && hasAnyRole(context.user.roles, ["trainer"]));
    const isClub = Boolean(context.user && hasAnyRole(context.user.roles, ["club"]));
    const waitingForPassword = Boolean(context.user?.needsDoorPassword);
    const [cabinet, ratings, prices, trainer, reviews, views, clubs, trainingClubs, clubReviews, writtenClubReviews, clubCounts, ownedTrainers] = await Promise.all([
      waitingForPassword
        ? Promise.resolve({
            phone: null,
            phoneVerified: false,
            emailVerified: true,
            createdAt: new Date(0).toISOString(),
            favoriteCount: 0,
            conversationCount: 0,
            reviews: [],
          })
        : getUserCabinetFn(),
      listTrainerRatingSummariesFn(),
      listTrainerPricesFn(),
      isTrainer && !waitingForPassword ? getOwnTrainerProfileFn() : Promise.resolve(null),
      isTrainer && !waitingForPassword ? listOwnTrainerReviewsFn() : Promise.resolve([]),
      isTrainer && !waitingForPassword ? getOwnTrainerViewStatsFn() : Promise.resolve(null),
      isClub && !waitingForPassword ? listOwnClubsFn() : Promise.resolve([]),
      isTrainer && !waitingForPassword ? listOwnTrainingClubsFn() : Promise.resolve([]),
      isClub && !waitingForPassword ? listOwnClubReviewsFn() : Promise.resolve([]),
      waitingForPassword ? Promise.resolve([]) : listOwnWrittenClubReviewsFn(),
      isClub && !waitingForPassword ? listOwnClubMenuCountsFn() : Promise.resolve({ reviews: 0, likes: 0 }),
      isClub && !waitingForPassword ? listClubOwnedTrainersFn() : Promise.resolve([]),
    ]);
    return { cabinet, ratings, prices, trainer, reviews, views, clubs, trainingClubs, clubReviews, writtenClubReviews, clubCounts, ownedTrainers };
  },
  component: MeLayout,
});

function withoutMine(label: string) {
  const next = label.replace(/^(Мой|Мои|Моя)\s+/u, "");
  return next.charAt(0).toLocaleUpperCase("ru") + next.slice(1);
}

function MeLayout() {
  const { user } = Route.useRouteContext();
  const { trainer, reviews, views, clubs, trainingClubs = [], clubReviews = [], clubCounts = { reviews: 0, likes: 0 }, ownedTrainers = [] } = Route.useLoaderData();
  const messaging = useMessaging();
  const live = useCabinetLive();
  const favorites = useOptionalFavorites();
  const { favoriteKeys } = useRouteContext({ from: "__root__" });
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [pending, setPending] = useState(false);
  const logout = useAuthServerFn(logoutFn);
  const accountFace = useLiveAvatar(user?.id, user?.avatarPath);
  if (!user) return null;

  const role = user.roles.map((item) => ROLE_LABELS[item]).join(", ");
  const active = pathname.startsWith("/me/messages")
    ? "messages"
    : pathname.startsWith("/me/clubs")
      ? "clubs"
      : pathname.startsWith("/me/trainers")
        ? "trainers"
      : pathname.startsWith("/me/blog")
        ? "blog"
        : pathname === "/me" || pathname === "/me/"
          ? "overview"
          : (SECTIONS.find((item) => pathname === item.to)?.id ?? "overview");
  const editingSlug = pathname.startsWith("/me/trainers/") ? pathname.slice("/me/trainers/".length).split("/")[0] : "";
  const editingTrainer = editingSlug && editingSlug !== "new"
    ? ownedTrainers.find((row) => row.slug === editingSlug) ?? null
    : null;
  const editingName = editingTrainer ? splitTrainerName(editingTrainer.name) : null;
  const face = editingTrainer?.photo || trainer?.photos[0] || trainer?.avatarPath || accountFace || null;
  const clubOnly = hasAnyRole(user.roles, ["club"]) && !hasAnyRole(user.roles, ["trainer"]);
  const items = SECTIONS.filter((item) => item.id !== "profile" || trainer)
    .filter(
      (item) =>
        item.id !== "clubs" ||
        clubs.length > 0 ||
        trainingClubs.length > 0 ||
        hasAnyRole(user.roles, ["club"]),
    )
    .filter((item) => item.id !== "trainers" || clubs.length > 0)
    .filter((item) => item.id !== "blog" || hasAnyRole(user.roles, ["trainer", "club"]))
    .map((item) => {
      const named = clubOnly ? { ...item, label: withoutMine(item.label) } : item;
      if (named.id === "messages") return { ...named, badge: messaging.total };
      if (named.id === "reviews")
        return { ...named, badge: live ? live.trainerReviews : reviews.length + clubReviews.length };
      if (named.id === "likes")
        return { ...named, badge: live ? live.trainerLikes : (views?.likes.total ?? 0) + clubCounts.likes };
      if (named.id === "favorites") return { ...named, badge: favoriteBadgeCount(favorites, favoriteKeys) };
      if (named.id === "bookings") return { ...named, badge: live?.bookings ?? 0 };
      if (named.id === "clubs" && clubs.length > 0 && !editingTrainer) {
        return { ...named, pages: clubMenuPages(clubs, "me") };
      }
      if (named.id !== "profile") return named;
      return active === "profile" ? named : { ...named, sections: undefined };
    });

  return (
    <CabinetShell
      title={
        editingTrainer || trainer
          ? "Личный кабинет тренера"
          : clubs.length > 0
            ? "Личный кабинет клуба"
            : "Личный кабинет"
      }
      firstName={editingName?.firstName || user.firstName}
      lastName={editingName ? editingName.lastName : user.lastName}
      role={role}
      profileSlug={editingTrainer?.slug || trainer?.slug}
      avatarUrl={face}
      items={items}
      active={active}
      logoutPending={pending}
      onLogout={() => {
        setPending(true);
        void logoutWithShell(() => logout())
          .then(() => {
            window.location.href = "/";
          })
          .finally(() => setPending(false));
      }}
    >
      <Outlet />
    </CabinetShell>
  );
}
