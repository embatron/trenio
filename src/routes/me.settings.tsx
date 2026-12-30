import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { AccountProfileForm } from "@/components/account-profile-form";
import { ClubAccountLegalForm } from "@/components/club-account-legal";
import { ClubAdminsForm } from "@/components/club-admins-form";
import { hasAnyRole } from "@/lib/auth/roles";
import { getOwnClubLegalFn } from "@/lib/clubs/account-legal-fn";
import { clubAccountScopeFn, listClubAdminsFn } from "@/lib/clubs/admins";

const meRoute = getRouteApi("/me");

export const Route = createFileRoute("/me/settings")({
  loader: async () => {
    const [legal, scope, admins] = await Promise.all([
      getOwnClubLegalFn(),
      clubAccountScopeFn(),
      listClubAdminsFn(),
    ]);
    return { legal, scope, admins };
  },
  head: () => ({
    meta: [
      { title: "Настройки · Я ищу тренера на trenio.by" },
      { name: "description", content: "Контакты, юридические поля, пароль, письма и уведомления." },
      { name: "robots", content: "noindex,follow" },
    ],
  }),
  component: MeSettingsPage,
});

function MeSettingsPage() {
  const { cabinet, trainer } = meRoute.useLoaderData();
  const { legal, scope, admins } = Route.useLoaderData();
  const { user } = meRoute.useRouteContext();
  if (!user) return null;
  const club = hasAnyRole(user.roles, ["club"]);
  const clubOnly = club && !hasAnyRole(user.roles, ["trainer"]);
  const face = trainer?.photos[0] || trainer?.avatarPath || null;
  const owner = Boolean(scope?.owner);

  return (
    <article className="cabinet-card">
      <h2>Настройки</h2>
      <AccountProfileForm
        user={user}
        phone={cabinet.phone}
        phoneVerified={cabinet.phoneVerified}
        profilePhoto={face}
        contactsHere={club}
        contactsTitle={club ? "Контакты" : undefined}
        contactsNote={
          club
            ? clubOnly
              ? "Название, почта и телефон этого аккаунта. Публичные контакты каждого клуба остаются на карточке клуба."
              : "Имя, почта и телефон этого аккаунта. Публичные контакты каждого клуба остаются на карточке клуба."
            : undefined
        }
        accountTitle={clubOnly}
        accountId={club ? user.id : undefined}
        afterProfile={
          club ? (
            <>
              {owner && legal ? <ClubAccountLegalForm initial={legal} /> : null}
              {owner ? <ClubAdminsForm clubs={admins.clubs} admins={admins.admins} /> : null}
            </>
          ) : null
        }
      />
    </article>
  );
}
