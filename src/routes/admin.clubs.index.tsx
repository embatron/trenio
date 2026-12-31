import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Fragment, useState } from "react";

import { CabinetIconBtn, CabinetTip } from "@/components/cabinet-col-head";
import { ClubPhotoCaptions } from "@/components/club-photo-captions";
import { ClubSeal } from "@/components/club-seal";
import { ClubStatusMark } from "@/components/club-status-mark";
import { AuthAlert, useAuthServerFn } from "@/lib/auth/use-auth-form";
import { authErrorText } from "@/lib/auth/errors";
import { listAdminClubsFn, setAdminClubStatusFn } from "@/lib/clubs/functions";
import { type ClubRecord } from "@/lib/clubs/model";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const EYE = "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z";
const EYE_OFF =
  "M3 3l18 18M10.6 10.6A3 3 0 0 0 12 15a3 3 0 0 0 2.4-4.4M9.9 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a18.5 18.5 0 0 1-3.2 4.4M6.1 6.1C3.8 7.8 2 12 2 12s3.5 7 10 7a10.4 10.4 0 0 0 4.2-.9";
const CLOCK = "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z";
const CROSS = "M6 6l12 12M18 6 6 18";
const EDIT = "M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z";
const IMAGE = "M4 6h16v12H4zM8 10h.01M4 16l5-5 4 4 3-3 4 4";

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
      <AuthAlert message={error} />
      <div className="cabinet-table-wrap">
        <table className="cabinet-table cabinet-table--club">
          <thead>
            <tr>
              <th>Клуб</th>
              <th>Город</th>
              <th>Владелец</th>
              <th>Профиль</th>
              <th className="is-status">Статус</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {clubs.map((club) => (
              <Fragment key={club.slug}>
              <tr>
                <td data-label="Клуб" className="is-person">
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
                <td data-label="Статус" className="is-status">
                  <ClubStatusMark status={club.status} />
                </td>
                <td data-label="Действия" className="is-actions">
                  <div className="cabinet-actions">
                    {club.status !== "published" ? (
                      <CabinetIconBtn label="Опубликовать" tone="approve" disabled={pending} onClick={() => change(club.slug, "published")}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={EYE} /><circle cx="12" cy="12" r="3" /></svg>
                      </CabinetIconBtn>
                    ) : (
                      <CabinetIconBtn label="Скрыть" disabled={pending} onClick={() => change(club.slug, "hidden")}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={EYE_OFF} /></svg>
                      </CabinetIconBtn>
                    )}
                    {club.status !== "draft" ? (
                      <CabinetIconBtn label="В черновик" disabled={pending} onClick={() => change(club.slug, "draft")}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={CLOCK} /></svg>
                      </CabinetIconBtn>
                    ) : null}
                    {club.status !== "declined" ? (
                      <CabinetIconBtn label="Отклонить" tone="reject" disabled={pending} onClick={() => change(club.slug, "declined")}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={CROSS} /></svg>
                      </CabinetIconBtn>
                    ) : (
                      <CabinetIconBtn label="Вернуть в черновики" disabled={pending} onClick={() => change(club.slug, "draft")}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={CLOCK} /></svg>
                      </CabinetIconBtn>
                    )}
                    <Link
                      className="cabinet-icon-btn cabinet-tip"
                      to="/admin/clubs/$slug"
                      params={{ slug: club.slug }}
                      aria-label="Изменить"
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={EDIT} /></svg>
                      <CabinetTip label="Изменить" />
                    </Link>
                    <CabinetIconBtn
                      label="Подписи"
                      onClick={() => setCaptionsFor((current) => (current === club.slug ? null : club.slug))}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={IMAGE} /></svg>
                    </CabinetIconBtn>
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
