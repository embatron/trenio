import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";

import { CabinetNotice } from "@/components/cabinet";
import { authErrorText } from "@/lib/auth/errors";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import { saveClubPlanFn } from "@/lib/clubs/functions";
import { clubPlanLabel, clubPlanOf, formatClubPlanDate } from "@/lib/clubs/plan";

export type ClubBookRow = {
  slug: string;
  name: string;
  city: string;
  address: string;
  promotionUntil: string | null;
};

function placeOf(club: ClubBookRow) {
  const place = [club.city, club.address].map((part) => part.trim()).filter(Boolean).join(", ");
  return place || "Адрес не указан";
}

function untilLabel(until: string | null) {
  if (!until) return "—";
  return formatClubPlanDate(until) || "—";
}

/** Every club of one account. Staff write each paid date. The owner reads the tariff. */
export function ClubAccountBooks({ clubs, staff }: { clubs: ClubBookRow[]; staff: boolean }) {
  return (
    <section className="cabinet-card">
      <style>{`.club-book-date { min-height: 44px; padding: 0 10px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--white); color: var(--dark); font: inherit; font-size: 16px; }`}</style>
      <h2>Бухгалтерия</h2>
      <p className="cabinet-note">
        {staff
          ? "Тарифы всех клубов. Дата стоит на клубе, список — на весь аккаунт."
          : "Тарифы всех ваших клубов. Дату ставит сотрудник."}
      </p>
      {clubs.length === 0 ? (
        <p className="cabinet-empty">Клубов пока нет.</p>
      ) : (
        <div className="cabinet-table-wrap">
          <table className="cabinet-table cabinet-table--club">
            <thead>
              <tr>
                <th>Клуб</th>
                <th>Адрес</th>
                <th>Тариф</th>
                <th>До</th>
                {staff ? <th>Оплачено до</th> : null}
              </tr>
            </thead>
            <tbody>
              {clubs.map((club) => (
                <tr key={club.slug}>
                  <td data-label="Клуб">
                    <Link to="/clubs/$slug" params={{ slug: club.slug }} target="_blank">
                      {club.name}
                    </Link>
                  </td>
                  <td data-label="Адрес">{placeOf(club)}</td>
                  <td data-label="Тариф">{clubPlanLabel(clubPlanOf(club.promotionUntil))}</td>
                  <td data-label="До">{untilLabel(club.promotionUntil)}</td>
                  {staff ? (
                    <td data-label="Оплачено до">
                      <ClubBookDate club={club} />
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ClubBookDate({ club }: { club: ClubBookRow }) {
  const savePlan = useAuthServerFn(saveClubPlanFn);
  const router = useRouter();
  const [until, setUntil] = useState(club.promotionUntil ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function store(next: string) {
    setPending(true);
    setError(null);
    void savePlan({ data: { slug: club.slug, until: next } })
      .then(async () => {
        setUntil(next);
        setNotice(next ? "Дата сохранена." : "Оплата снята.");
        await router.invalidate();
      })
      .catch((caught: unknown) => setError(authErrorText(caught)))
      .finally(() => setPending(false));
  }

  return (
    <div className="club-repeat__actions">
      <input
        className="club-book-date"
        type="date"
        aria-label={`Оплачено до, ${club.name}`}
        value={until}
        onChange={(event) => setUntil(event.target.value)}
      />
      <button
        type="button"
        className="cabinet-form__submit"
        disabled={pending || !/^\d{4}-\d{2}-\d{2}$/.test(until)}
        onClick={() => store(until)}
      >
        Сохранить
      </button>
      {club.promotionUntil ? (
        <button type="button" className="cabinet-form__ghost" disabled={pending} onClick={() => store("")}>
          Снять
        </button>
      ) : null}
      {error ? <p className="cabinet-note">{error}</p> : null}
      {notice ? <CabinetNotice title="Готово" message={notice} onClose={() => setNotice(null)} /> : null}
    </div>
  );
}
