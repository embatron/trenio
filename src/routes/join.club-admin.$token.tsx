import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { AuthStyles } from "@/components/auth-styles";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { acceptClubAdminInviteFn, peekClubAdminInviteFn } from "@/lib/clubs/admins";
import { AuthAlert, useAuthServerFn, useAuthSubmit } from "@/lib/auth/use-auth-form";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/join/club-admin/$token")({
  loader: async ({ params }) => {
    try {
      return await peekClubAdminInviteFn({ data: { token: params.token } });
    } catch {
      return null;
    }
  },
  head: () => ({
    meta: [{ title: "Админ клуба — trenio.by" }, NOINDEX_FOLLOW],
  }),
  component: ClubAdminInvitePage,
});

function ClubAdminInvitePage() {
  const invite = Route.useLoaderData();
  const { token } = Route.useParams();
  const router = useRouter();
  const accept = useAuthServerFn(acceptClubAdminInviteFn);
  const { error, pending, run } = useAuthSubmit();
  const [password, setPassword] = useState("");

  return (
    <>
      <AuthStyles />
      <SiteHeader />
      <div className="auth-page">
        <main className="auth-main">
          <div className="auth-card">
            <div className="auth-card__head">
              <h1 className="auth-title">Админ клуба</h1>
              {invite ? (
                <p className="auth-sub">
                  Вас назначили админом клуба «{invite.clubName}». Задайте пароль для {invite.email}. После этого
                  можно править этот клуб и его тренеров.
                </p>
              ) : (
                <p className="auth-sub">Ссылка больше не действует.</p>
              )}
            </div>
            {invite ? (
              <form
                className="auth-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(
                    () => accept({ data: { token, password } }),
                    async (result) => {
                      await router.invalidate();
                      await router.navigate({ to: "/me/clubs/$slug", params: { slug: result.clubSlug } });
                    },
                  );
                }}
              >
                <label className="auth-field">
                  <span className="auth-field__label">Пароль</span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    autoComplete="new-password"
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </label>
                {error ? <AuthAlert message={error} /> : null}
                <button type="submit" disabled={pending}>
                  Открыть клуб
                </button>
              </form>
            ) : null}
          </div>
        </main>
      </div>
      <SiteFooter />
    </>
  );
}
