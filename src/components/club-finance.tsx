import { useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";

import { CabinetNotice } from "@/components/cabinet";
import { authErrorText } from "@/lib/auth/errors";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import { saveClubPlanFn } from "@/lib/clubs/functions";
import type { ClubFinanceAccount } from "@/lib/clubs/finance-view";
import { clubPlanLabel, clubPlanOf, formatClubPlanDate } from "@/lib/clubs/plan";

function placeOf(club: ClubFinanceAccount["clubs"][number]) {
  const place = [club.city, club.address].map((part) => part.trim()).filter(Boolean).join(", ");
  return place || "Адрес не указан";
}

function untilLabel(until: string | null) {
  if (!until) return "—";
  return formatClubPlanDate(until) || "—";
}

/** One tariff per club account. Staff write that date. The owner reads it. */
export function ClubAccountBooks({ accounts, staff }: { accounts: ClubFinanceAccount[]; staff: boolean }) {
  return (
    <section className="cabinet-card">
      <style>{`.club-book-date { min-height: 44px; padding: 0 10px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--white); color: var(--dark); font: inherit; font-size: 16px; } .club-book-account { display: grid; gap: 12px; } .club-book-account + .club-book-account { margin-top: 24px; }`}</style>
      <h2>Бухгалтерия</h2>
      <p className="cabinet-note">
        {staff
          ? "Тариф стоит на аккаунте и покрывает все клубы этого владельца."
          : "Тариф вашего аккаунта покрывает все ваши клубы. Дату ставит сотрудник."}
      </p>
      {accounts.length === 0 ? (
        <p className="cabinet-empty">Клубов пока нет.</p>
      ) : (
        accounts.map((account) => (
          <article className="club-book-account" key={account.userId ?? account.clubs[0]?.slug ?? account.login}>
            <h3>{account.name}</h3>
            <p className="cabinet-note">{account.login}</p>
            <p>
              Тариф: {clubPlanLabel(clubPlanOf(account.promotionUntil))}. До {untilLabel(account.promotionUntil)}.
            </p>
            {staff && account.userId ? <ClubBookDate account={account} /> : null}
            <div className="cabinet-table-wrap">
              <table className="cabinet-table cabinet-table--club">
                <thead>
                  <tr>
                    <th>Клуб</th>
                    <th>Адрес</th>
                  </tr>
                </thead>
                <tbody>
                  {account.clubs.map((club) => (
                    <tr key={club.slug}>
                      <td data-label="Клуб">
                        <Link to="/clubs/$slug" params={{ slug: club.slug }} target="_blank">
                          {club.name}
                        </Link>
                      </td>
                      <td data-label="Адрес">{placeOf(club)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        ))
      )}
    </section>
  );
}

function ClubBookDate({ account }: { account: ClubFinanceAccount }) {
  const savePlan = useAuthServerFn(saveClubPlanFn);
  const router = useRouter();
  const [until, setUntil] = useState(account.promotionUntil ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function store(next: string) {
    if (!account.userId) return;
    setPending(true);
    setError(null);
    void savePlan({ data: { userId: account.userId, until: next } })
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
        aria-label={`Оплачено до, ${account.name}`}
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
      {account.promotionUntil ? (
        <button type="button" className="cabinet-form__ghost" disabled={pending} onClick={() => store("")}>
          Снять
        </button>
      ) : null}
      {error ? <p className="cabinet-note">{error}</p> : null}
      {notice ? <CabinetNotice title="Готово" message={notice} onClose={() => setNotice(null)} /> : null}
    </div>
  );
}
