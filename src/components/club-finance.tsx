import { useState } from "react";
import { useRouter } from "@tanstack/react-router";

import { CabinetNotice } from "@/components/cabinet";
import { authErrorText } from "@/lib/auth/errors";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import { clubPaid } from "@/lib/clubs/entity";
import { saveClubPlanFn } from "@/lib/clubs/functions";
import type { OwnClubRecord } from "@/lib/clubs/model";
import { clubPlanOf, formatClubPlanDate } from "@/lib/clubs/plan";

/** This club's paid date. Staff write it. Everyone else reads what the date opens. */
export function ClubFinanceDesk({ club, staff }: { club: OwnClubRecord; staff: boolean }) {
  const savePlan = useAuthServerFn(saveClubPlanFn);
  const router = useRouter();
  const [until, setUntil] = useState(club.promotionUntil ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const paid = clubPaid(club.promotionUntil) === "paid";

  function store(next: string) {
    setPending(true);
    setError(null);
    void savePlan({ data: { slug: club.slug, until: next } })
      .then(async () => {
        setUntil(next);
        setNotice(next ? "Дата оплаты сохранена." : "Оплата снята.");
        await router.invalidate();
      })
      .catch((caught: unknown) => setError(authErrorText(caught)))
      .finally(() => setPending(false));
  }

  return (
    <section className="cabinet-card">
      <h2>Бухгалтерия</h2>
      <p className="cabinet-note">{paid ? paidLine(club) : unpaidLine(club)}</p>
      <div className="cabinet-section">
        <h3>{paid ? "Оплачен" : "Не оплачен"}</h3>
        <p className="cabinet-note">
          Пока дата покрывает сегодняшний день в Минске, на странице видны акции и вопросы, а тренеры
          клуба попадают на общую карту. Пустая или прошедшая дата это закрывает.
        </p>
        {staff ? (
          <>
            <label>
              <span>Оплачено до</span>
              <input type="date" value={until} onChange={(event) => setUntil(event.target.value)} />
            </label>
            <div className="club-repeat__actions">
              <button
                type="button"
                className="cabinet-form__submit"
                disabled={pending || !/^\d{4}-\d{2}-\d{2}$/.test(until)}
                onClick={() => store(until)}
              >
                Сохранить дату
              </button>
              {club.promotionUntil ? (
                <button
                  type="button"
                  className="cabinet-form__ghost"
                  disabled={pending}
                  onClick={() => store("")}
                >
                  Снять оплату
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <p className="cabinet-note">Дату оплаты ставит сотрудник.</p>
        )}
        {error ? <p className="cabinet-note">{error}</p> : null}
      </div>
      {notice ? <CabinetNotice title="Готово" message={notice} onClose={() => setNotice(null)} /> : null}
    </section>
  );
}

function paidLine(club: OwnClubRecord): string {
  const until = club.promotionUntil;
  if (clubPlanOf(until) === "promotion" && until) {
    return `Тариф «Продвижение», оплачено до ${formatClubPlanDate(until)}.`;
  }
  return "Тариф «Продвижение».";
}

function unpaidLine(club: OwnClubRecord): string {
  const until = club.promotionUntil;
  if (until) return `Тариф «Базовый». Оплата до ${formatClubPlanDate(until)} закончилась.`;
  return "Тариф «Базовый».";
}
