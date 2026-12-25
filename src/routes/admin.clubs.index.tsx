import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Fragment, useState } from "react";

import { ClubPhotoCaptions } from "@/components/club-photo-captions";
import { ClubSeal } from "@/components/club-seal";
import { AuthAlert, useAuthServerFn } from "@/lib/auth/use-auth-form";
import { authErrorText } from "@/lib/auth/errors";
import { listAdminClubsFn, setAdminClubStatusFn } from "@/lib/clubs/functions";
import { CLUB_STATUS_LABEL, type ClubRecord } from "@/lib/clubs/model";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/admin/clubs/")({
  loader: async () => ({ clubs: await listAdminClubsFn() }),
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
  const [captionsFor, setCaptionsFor] = useState<string | null>(null);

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
      <h2 className="club-list__title">
        <span>Клубы</span>
        <Link className="cabinet-form__submit" to="/admin/clubs/new">
          Добавить клуб
        </Link>
      </h2>
      <p className="cabinet-note cabinet-note--lede">
        Реальные клубы и секции каталога: владелец, статус и предпросмотр. {clubs.length}
      </p>
      <AuthAlert message={error} />
      <div className="cabinet-table-wrap">
        <table className="cabinet-table cabinet-table--club">
          <thead>
            <tr>
              <th>Клуб</th>
              <th>Город</th>
              <th>Владелец</th>
              <th>Профиль</th>
              <th>Статус</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {clubs.map((club) => (
              <Fragment key={club.slug}>
              <tr>
                <td data-label="Клуб">
                  <div className="cabinet-person">
                    <div className="cabinet-person__text">
                      <strong>
                        <Link to="/clubs/$slug" params={{ slug: club.slug }} target="_blank">
                          {club.name}
                        </Link>
                      </strong>
                      <span className="cabinet-person__meta">
                        {club.sports.map((sport) => sport.label).join(", ") || "направление не указано"}
                      </span>
                    </div>
                  </div>
                </td>
                <td data-label="Город">{club.city}</td>
                <td data-label="Владелец">{club.ownerEmail ?? "—"}</td>
                <td data-label="Профиль">
                  <span className="club-admin-ready">
                    <ClubSeal trusted={club.trusted === true} />
                    {club.trusted ? "Подтверждён" : "Не подтверждён"}
                  </span>
                </td>
                <td data-label="Статус">
                  <span className={`cabinet-status cabinet-status--${club.status}`}>
                    {CLUB_STATUS_LABEL[club.status]}
                  </span>
                </td>
                <td data-label="Действия">
                  <div className="cabinet-actions">
                    {club.status !== "published" ? (
                      <button
                        type="button"
                        className="cabinet-form__submit"
                        disabled={pending}
                        onClick={() => change(club.slug, "published")}
                      >
                        Опубликовать
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="cabinet-form__ghost"
                        disabled={pending}
                        onClick={() => change(club.slug, "hidden")}
                      >
                        Скрыть
                      </button>
                    )}
                    {club.status !== "draft" ? (
                      <button
                        type="button"
                        className="cabinet-form__ghost"
                        disabled={pending}
                        onClick={() => change(club.slug, "draft")}
                      >
                        В черновик
                      </button>
                    ) : null}
                    {club.status !== "declined" ? (
                      <button
                        type="button"
                        className="cabinet-form__ghost"
                        disabled={pending}
                        onClick={() => change(club.slug, "declined")}
                      >
                        Отклонить
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="cabinet-form__ghost"
                        disabled={pending}
                        onClick={() => change(club.slug, "draft")}
                      >
                        Вернуть в черновики
                      </button>
                    )}
                    <Link className="cabinet-form__ghost" to="/admin/clubs/$slug" params={{ slug: club.slug }}>
                      Изменить
                    </Link>
                    <button
                      type="button"
                      className="cabinet-form__ghost"
                      aria-expanded={captionsFor === club.slug}
                      onClick={() => setCaptionsFor((current) => (current === club.slug ? null : club.slug))}
                    >
                      Подписи
                    </button>
                  </div>
                </td>
              </tr>
              {captionsFor === club.slug ? (
                <tr>
                  <td colSpan={6}>
                    <ClubPhotoCaptions slug={club.slug} photos={club.photos} />
                  </td>
                </tr>
              ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {clubs.length === 0 ? (
        <p className="cabinet-empty">Клубов пока нет. Добавьте первый клуб.</p>
      ) : null}
    </section>
  );
}
