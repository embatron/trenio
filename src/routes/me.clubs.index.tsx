import { useState } from "react";
import { createFileRoute, getRouteApi, Link, useRouter } from "@tanstack/react-router";

import { CabinetModal, CabinetNotice } from "@/components/cabinet";
import { duplicateOwnClubFn } from "@/lib/clubs/functions";
import { CLUB_STATUS_LABEL, CLUB_TYPE_LABEL, type OwnClubRecord } from "@/lib/clubs/model";
import { authErrorText } from "@/lib/auth/errors";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const meRoute = getRouteApi("/me");

export const Route = createFileRoute("/me/clubs/")({
  head: () => ({ meta: [{ title: "Мои клубы · личный кабинет · trenio.by" }, NOINDEX_FOLLOW] }),
  component: OwnClubsPage,
});

function clubFace(club: OwnClubRecord) {
  if (club.logoPath) return club.logoPath;
  return club.photos.find((photo) => photo.kind !== "video")?.path ?? "";
}

function clubAddress(club: OwnClubRecord) {
  const lines = club.places
    .map((place) =>
      [place.city || club.city, place.district, place.address]
        .map((part) => part.trim())
        .filter(Boolean)
        .join(", "),
    )
    .filter(Boolean);
  if (lines.length > 0) return lines.join(" · ");
  const fallback = [club.city, club.district, club.address]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");
  if (fallback) return fallback;
  return club.onlineOnly ? "Только онлайн" : "Адрес не указан";
}

function OwnClubsPage() {
  const { clubs } = meRoute.useLoaderData();
  const router = useRouter();
  const copyClub = useAuthServerFn(duplicateOwnClubFn);
  const [ask, setAsk] = useState<OwnClubRecord | null>(null);
  const [copying, setCopying] = useState(false);
  const [notice, setNotice] = useState<{ title: string; message: string } | null>(null);

  async function copy(club: OwnClubRecord) {
    setCopying(true);
    try {
      await copyClub({ data: { slug: club.slug } });
      setAsk(null);
      await router.invalidate();
      setNotice({
        title: "Клуб скопирован",
        message: "Черновик стоит в списке. Карточка, контакты и тренеры те же, дата оплаты пустая.",
      });
    } catch (error) {
      setAsk(null);
      setNotice({ title: "Не удалось скопировать", message: authErrorText(error) });
    } finally {
      setCopying(false);
    }
  }

  return (
    <section className="cabinet-card">
      <h2 className="club-list__title">
        <span>Мои клубы</span>
        <Link className="cabinet-form__submit" to="/join/club">
          Добавить клуб
        </Link>
      </h2>
      <p className="cabinet-note club-list__note">Страницы клубов и секций, которыми вы управляете.</p>
      {clubs.length === 0 ? (
        <p className="cabinet-empty">
          Добавьте первый клуб: укажите адрес, направления и контакт для записи.
        </p>
      ) : (
        <div className="cabinet-table-wrap">
          <table className="cabinet-table cabinet-table--club">
            <thead>
              <tr>
                <th>Клуб</th>
                <th>Адрес</th>
                <th>Тип</th>
                <th>Статус</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {clubs.map((club) => {
                const face = clubFace(club);
                const canCopy = club.membershipRole === "owner" || club.membershipRole === "manager";
                return (
                  <tr key={club.id}>
                    <td data-label="Клуб">
                      <Link className="cabinet-person" to="/clubs/$slug" params={{ slug: club.slug }}>
                        {face ? (
                          <img src={face} alt="" />
                        ) : (
                          <span className="cabinet-person__mark" aria-hidden="true">
                            {club.name.slice(0, 1).toLocaleUpperCase("ru")}
                          </span>
                        )}
                        <div className="cabinet-person__text">
                          <strong>{club.name}</strong>
                          <span className="cabinet-person__meta">
                            {club.sports.map((sport) => sport.label).join(", ") || CLUB_TYPE_LABEL[club.type]}
                          </span>
                        </div>
                      </Link>
                    </td>
                    <td data-label="Адрес">{clubAddress(club)}</td>
                    <td data-label="Тип">{CLUB_TYPE_LABEL[club.type]}</td>
                    <td data-label="Статус">
                      <span className={`cabinet-status cabinet-status--${club.status}`}>
                        {CLUB_STATUS_LABEL[club.status]}
                      </span>
                    </td>
                    <td data-label="Действия">
                      <div className="cabinet-actions">
                        <Link
                          className="cabinet-icon-btn"
                          to="/me/clubs/$slug"
                          params={{ slug: club.slug }}
                          aria-label="Редактировать"
                          title="Редактировать"
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M12 20h8" />
                            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z" />
                          </svg>
                        </Link>
                        <Link
                          className="cabinet-icon-btn"
                          to="/clubs/$slug"
                          params={{ slug: club.slug }}
                          target="_blank"
                          aria-label="Просмотр"
                          title="Просмотр"
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        </Link>
                        {canCopy ? (
                          <button
                            type="button"
                            className="cabinet-icon-btn"
                            aria-label="Скопировать"
                            title="Скопировать"
                            disabled={copying}
                            onClick={() => setAsk(club)}
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <rect x="8" y="8" width="12" height="12" rx="2" />
                              <path d="M4 16V6a2 2 0 0 1 2-2h10" />
                            </svg>
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {ask ? (
        <CabinetModal onClick={() => (copying ? undefined : setAsk(null))}>
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="club-copy-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="club-copy-title">Скопировать клуб</h2>
            <p>
              «{ask.name}» станет черновиком с той же карточкой, контактами и тренерами. Дата оплаты не копируется.
            </p>
            <div className="cabinet-actions">
              <button type="button" className="cabinet-form__submit" disabled={copying} onClick={() => void copy(ask)}>
                {copying ? "Копирование…" : "Скопировать"}
              </button>
              <button type="button" className="cabinet-form__ghost" disabled={copying} onClick={() => setAsk(null)}>
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
      {notice ? (
        <CabinetNotice title={notice.title} message={notice.message} onClose={() => setNotice(null)} />
      ) : null}
    </section>
  );
}
