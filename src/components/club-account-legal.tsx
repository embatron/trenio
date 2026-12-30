import { useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { CabinetNotice } from "@/components/cabinet";
import { authErrorMessage } from "@/lib/auth/errors";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import {
  CLUB_LEGAL_FORMS,
  CLUB_REQUISITES_MAX,
  type ClubAccountLegal,
  type ClubLegalForm,
} from "@/lib/clubs/account-legal";
import { saveOwnClubLegalFn } from "@/lib/clubs/account-legal-fn";

export function ClubAccountLegalForm({ initial }: { initial: ClubAccountLegal }) {
  const router = useRouter();
  const save = useAuthServerFn(saveOwnClubLegalFn);
  const [form, setForm] = useState<ClubLegalForm>(initial.form);
  const [name, setName] = useState(initial.name);
  const [unp, setUnp] = useState(initial.unp);
  const [address, setAddress] = useState(initial.address);
  const [requisites, setRequisites] = useState(initial.requisites);
  const [pending, setPending] = useState(false);
  const [popup, setPopup] = useState<{ title: string; message: string } | null>(null);

  return (
    <>
      <form
        className="cabinet-form"
        onSubmit={(event) => {
          event.preventDefault();
          setPending(true);
          void save({ data: { form, name, unp, address, requisites } })
            .then(async (saved) => {
              setForm(saved.form);
              setName(saved.name);
              setUnp(saved.unp);
              setAddress(saved.address);
              setRequisites(saved.requisites);
              setPopup({ title: "Готово", message: "Юридические поля сохранены." });
              await router.invalidate();
            })
            .catch((error: unknown) => {
              const message = authErrorMessage(error);
              if (message) setPopup({ title: "Не получилось", message });
            })
            .finally(() => setPending(false));
        }}
      >
        <section className="cabinet-section">
          <h3>Юридическая информация</h3>
          <p className="cabinet-note">
            Эти поля относятся к аккаунту клуба и покрывают все его клубы. На странице клуба они не
            показываются.
          </p>
          <label>
            <span>Форма</span>
            <select value={form} onChange={(event) => setForm(event.target.value as ClubLegalForm)}>
              {CLUB_LEGAL_FORMS.map((item) => (
                <option key={item.id || "none"} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Полное наименование</span>
            <input
              value={name}
              maxLength={240}
              autoComplete="organization"
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            <span>УНП</span>
            <input
              value={unp}
              inputMode="numeric"
              maxLength={16}
              autoComplete="off"
              onChange={(event) => setUnp(event.target.value)}
            />
          </label>
          <label>
            <span>Юридический адрес</span>
            <input
              value={address}
              maxLength={240}
              autoComplete="street-address"
              onChange={(event) => setAddress(event.target.value)}
            />
          </label>
          <label>
            <span>Реквизиты</span>
            <textarea
              value={requisites}
              maxLength={CLUB_REQUISITES_MAX}
              rows={5}
              onChange={(event) => setRequisites(event.target.value)}
            />
          </label>
          <button className="cabinet-form__submit" type="submit" disabled={pending}>
            {pending ? "Сохранение…" : "Сохранить"}
          </button>
        </section>
      </form>
      {popup ? (
        <CabinetNotice title={popup.title} message={popup.message} onClose={() => setPopup(null)} />
      ) : null}
    </>
  );
}
