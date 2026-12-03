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
      <div className="cabinet-card__head">
        <div>
          <h1>Мои клубы</h1>
          <p className="cabinet-note">Страницы клубов и секций, которыми вы управляете.</p>
        </div>
        <Link className="cabinet-form__submit" to="/join/club">
          Добавить клуб
        </Link>
      </div>
      {clubs.length === 0 ? (
        <div className="cabinet-empty">
          <p>Добавьте первый клуб: укажите адрес, направления и контакт для записи.</p>
          <Link to="/join/club">Добавить клуб</Link>
        </div>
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
                    <strong>{club.name}</strong>
                    <span className="cabinet-note">
                      {club.sports.map((sport) => sport.label).join(", ")}
                    </span>
                  </td>
                  <td>{club.city}</td>
                  <td>{CLUB_TYPE_LABEL[club.type]}</td>
                  <td>{CLUB_STATUS_LABEL[club.status]}</td>
                  <td>
                    <Link to="/me/clubs/$slug" params={{ slug: club.slug }}>
                      Редактировать
                    </Link>
                    {" · "}
                    <Link to="/clubs/$slug" params={{ slug: club.slug }} target="_blank">
                      Просмотр
                    </Link>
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
