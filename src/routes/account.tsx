import { createFileRoute, Outlet, redirect, useRouteContext, useRouterState } from "@tanstack/react-router";
import { useState } from "react";

import { CabinetShell, type AccountSectionPath, type CabinetIcon } from "@/components/cabinet";
import { useCabinetLive } from "@/components/cabinet-live";
import { favoriteBadgeCount, useOptionalFavorites } from "@/components/favorites-store";
import { useMessaging } from "@/components/messages/messages-live";
import { logoutFn } from "@/lib/auth/functions";
import { logoutWithShell } from "@/lib/native/shell";
import { useLiveAvatar } from "@/lib/auth/live-avatar";
import { loginReturn } from "@/lib/auth/return-path";
import { deniedCabinetTarget, ROLE_LABELS } from "@/lib/auth/roles";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import { getUserCabinetFn } from "@/lib/cabinet";
import { listTrainerPricesFn } from "@/lib/catalog/trainer-price";
import { listTrainerRatingSummariesFn } from "@/lib/catalog/trainer-reviews";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const SECTIONS: Array<{ id: string; label: string; icon: CabinetIcon; to: AccountSectionPath }> = [
  { id: "profile", label: "Профиль", icon: "overview", to: "/account" },
  { id: "messages", label: "Мои сообщения", icon: "messages", to: "/account/messages" },
  { id: "reviews", label: "Мои отзывы", icon: "reviews", to: "/account/reviews" },
  { id: "bookings", label: "Мои записи", icon: "bookings", to: "/account/bookings" },
  { id: "favorites", label: "Избранное", icon: "favorites", to: "/account/favorites" },
  { id: "settings", label: "Настройки", icon: "profile", to: "/account/settings" },
  { id: "join", label: "Стать тренером", icon: "join", to: "/join/trainer" },
];

export const Route = createFileRoute("/account")({
  beforeLoad: ({ context, location }) => {
    if (!context.user) {
      const next = loginReturn(location.pathname, location.searchStr, "/account");
      throw redirect({ to: "/auth/login", search: { redirect: next } });
    }
    const away = deniedCabinetTarget("account", context.user.roles, location.pathname, location.searchStr);
    if (away) throw redirect({ href: away });
  },
  head: () => ({ meta: [{ title: "Кабинет — Я ищу тренера на trenio.by" }, NOINDEX_FOLLOW] }),
  loader: async () => {
    const [cabinet, ratings, prices] = await Promise.all([getUserCabinetFn(), listTrainerRatingSummariesFn(), listTrainerPricesFn()]);
    return { cabinet, ratings, prices };
  },
  component: AccountLayout,
});

function AccountLayout() {
  const { user } = Route.useRouteContext();
  const { cabinet } = Route.useLoaderData();
  const messaging = useMessaging();
  const live = useCabinetLive();
  const favorites = useOptionalFavorites();
  const { favoriteKeys } = useRouteContext({ from: "__root__" });
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [pending, setPending] = useState(false);
  const logout = useAuthServerFn(logoutFn);
  const face = useLiveAvatar(user?.id, user?.avatarPath);
  if (!user) return null;

  const role = user.roles.map((item) => ROLE_LABELS[item]).join(", ");
  const active = pathname === "/account" || pathname === "/account/"
    ? "profile"
    : pathname.startsWith("/account/messages")
      ? "messages"
      : SECTIONS.find((item) => pathname === item.to)?.id ?? "profile";
  const items = SECTIONS.map((item) => {
    if (item.id === "messages") return { ...item, badge: messaging.total };
    if (item.id === "reviews") return { ...item, badge: live ? live.accountReviews : cabinet.reviews.length };
    if (item.id === "bookings") return { ...item, badge: live?.bookings ?? 0 };
    if (item.id === "favorites") return { ...item, badge: favoriteBadgeCount(favorites, favoriteKeys) };
    return item;
  });

  return (
    <CabinetShell
      title="Личный кабинет"
      firstName={user.firstName}
      lastName={user.lastName}
      role={role}
      avatarUrl={face || null}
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
