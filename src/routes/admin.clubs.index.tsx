import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { AuthAlert, useAuthServerFn } from "@/lib/auth/use-auth-form";
import { authErrorText } from "@/lib/auth/errors";
import { listAdminClubsFn, setAdminClubStatusFn } from "@/lib/clubs/functions";
import { CLUB_STATUS_LABEL, type ClubRecord } from "@/lib/clubs/model";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/admin/clubs/")({
  loader: () => listAdminClubsFn(),
  head: () => ({ meta: [{ title: "Клубы · кабинет администратора · trenio.by" }, NOINDEX_FOLLOW] }),
  component: AdminClubsPage,
});

function AdminClubsPage() {
  const { clubs } = Route.useLoaderData() as {
    clubs: Awaited<ReturnType<typeof listAdminClubsFn>>;
  };
  const setStatus = useAuthServerFn(setAdminClubStatusFn);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function change(slug: string, status: ClubRecord["status"]) {
    setPending(true);
    setError(null);
    void setStatus({ data: { slug, status } })
      .then(() => router.invalidate())
      .catch((reason: unknown) => setError(authErrorText(reason)))
      .finally(() => setPending(false));
  }

  return (
    <section className="cabinet-card">
      <div className="cabinet-card__head">
        <div>
          <h1>Клубы</h1>
          <p className="cabinet-note">
            Реальные клубы и секции каталога: владелец, статус и предпросмотр.
          </p>
        </div>
        <span>{clubs.length}</span>
      </div>
      <AuthAlert message={error} />
      <div className="cabinet-table-wrap">
        <table className="cabinet-table">
          <thead>
            <tr>
              <th>Клуб</th>
              <th>Город</th>
              <th>Направления</th>
              <th>Владелец</th>
              <th>Статус</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {clubs.map((club) => (
              <tr key={club.slug}>
                <td>
                  <Link to="/clubs/$slug" params={{ slug: club.slug }} target="_blank">
                    {club.name}
                  </Link>
                </td>
                <td>{club.city}</td>
                <td>{club.sports.map((sport) => sport.label).join(", ")}</td>
                <td>{club.ownerEmail ?? "—"}</td>
                <td>{CLUB_STATUS_LABEL[club.status]}</td>
                <td>
                  {club.status !== "published" ? (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => change(club.slug, "published")}
                    >
                      Опубликовать
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => change(club.slug, "hidden")}
                    >
                      Скрыть
                    </button>
                  )}
                  {club.status !== "archived" ? (
                    <>
                      {" · "}
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => change(club.slug, "archived")}
                      >
                        В архив
                      </button>
                    </>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {clubs.length === 0 ? (
        <p className="cabinet-empty">Клубы появятся после добавления через `/join/club`.</p>
      ) : null}
    </section>
  );
}
