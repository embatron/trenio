import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";

import { CLUB_STATUS_LABEL, CLUB_TYPE_LABEL } from "@/lib/clubs/model";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const meRoute = getRouteApi("/me");

export const Route = createFileRoute("/me/clubs/")({
  head: () => ({ meta: [{ title: "Мои клубы · личный кабинет · trenio.by" }, NOINDEX_FOLLOW] }),
  component: OwnClubsPage,
});

function OwnClubsPage() {
  const { clubs } = meRoute.useLoaderData();
  return (
    <section className="cabinet-card">
      <h2>Мои клубы</h2>
      <div className="cabinet-form">
        <p className="cabinet-note">Страницы клубов и секций, которыми вы управляете.</p>
        <Link className="cabinet-form__submit" to="/join/club">
          Добавить клуб
        </Link>
      </div>
      {clubs.length === 0 ? (
        <p className="cabinet-empty">
          Добавьте первый клуб: укажите адрес, направления и контакт для записи.
        </p>
      ) : (
        <div className="cabinet-table-wrap">
          <table className="cabinet-table">
            <thead>
              <tr>
                <th>Клуб</th>
                <th>Город</th>
                <th>Тип</th>
                <th>Статус</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {clubs.map((club) => (
                <tr key={club.id}>
                  <td>
                    <div className="cabinet-person">
                      <div className="cabinet-person__text">
                        <strong>{club.name}</strong>
                        <span className="cabinet-person__meta">
                          {club.sports.map((sport) => sport.label).join(", ") || CLUB_TYPE_LABEL[club.type]}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td>{club.city}</td>
                  <td>{CLUB_TYPE_LABEL[club.type]}</td>
                  <td>
                    <span className={`cabinet-status cabinet-status--${club.status}`}>
                      {CLUB_STATUS_LABEL[club.status]}
                    </span>
                  </td>
                  <td>
                    <div className="cabinet-actions">
                      <Link className="cabinet-form__ghost" to="/me/clubs/$slug" params={{ slug: club.slug }}>
                        Редактировать
                      </Link>
                      <Link className="cabinet-form__ghost" to="/clubs/$slug" params={{ slug: club.slug }} target="_blank">
                        Просмотр
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
