import { useState } from "react";
import { useRouter } from "@tanstack/react-router";

import { CabinetNotice } from "@/components/cabinet";
import { authErrorText } from "@/lib/auth/errors";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import {
  inviteClubAdminFn,
  revokeClubAdminFn,
  type ClubAdminRow,
} from "@/lib/clubs/admins";

export function ClubAdminsForm({
  clubs,
  admins,
}: {
  clubs: Array<{ slug: string; name: string }>;
  admins: ClubAdminRow[];
}) {
  const router = useRouter();
  const invite = useAuthServerFn(inviteClubAdminFn);
  const revoke = useAuthServerFn(revokeClubAdminFn);
  const [email, setEmail] = useState("");
  const [clubSlug, setClubSlug] = useState(clubs[0]?.slug ?? "");
  const [pending, setPending] = useState(false);
  const [link, setLink] = useState("");
  const [notice, setNotice] = useState<{ title: string; message: string } | null>(null);

  if (clubs.length === 0) return null;

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice({ title: "Ссылка скопирована", message: "Отправьте её админу этого клуба." });
    } catch {
      setNotice({ title: "Ссылка", message: value });
    }
  }

  return (
    <section className="cabinet-form">
      <h3>Админы клубов</h3>
      <p className="cabinet-note">
        Админ получает свой аккаунт и правит только назначенный клуб и его тренеров. Аккаунт владельца он не открывает.
      </p>
      <form
        className="cabinet-form"
        onSubmit={(event) => {
          event.preventDefault();
          setPending(true);
          void invite({ data: { email, clubSlug } })
            .then(async (result) => {
              setLink(result.link);
              setEmail("");
              await router.invalidate();
            })
            .catch((error) => setNotice({ title: "Не получилось", message: authErrorText(error) }))
            .finally(() => setPending(false));
        }}
      >
        <label>
          <span>Почта админа</span>
          <input
            type="email"
            required
            value={email}
            autoComplete="off"
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          <span>Клуб</span>
          <select value={clubSlug} onChange={(event) => setClubSlug(event.target.value)}>
            {clubs.map((club) => (
              <option key={club.slug} value={club.slug}>
                {club.name}
              </option>
            ))}
          </select>
        </label>
        <button className="cabinet-form__submit" type="submit" disabled={pending}>
          Назначить админа
        </button>
      </form>
      {link ? (
        <p className="cabinet-form__actions">
          <input readOnly value={link} aria-label="Ссылка для админа" />
          <button className="cabinet-form__ghost" type="button" onClick={() => void copy(link)}>
            Скопировать ссылку
          </button>
        </p>
      ) : null}
      {admins.length > 0 ? (
        <ul>
          {admins.map((admin) => (
            <li key={admin.id}>
              <span>
                {admin.email} · {admin.clubName} · {admin.status === "active" ? "назначен" : "ждёт ссылку"}
              </span>
              {admin.link ? (
                <button className="cabinet-edit" type="button" onClick={() => void copy(admin.link)}>
                  Скопировать ссылку
                </button>
              ) : null}
              <button
                className="cabinet-edit"
                type="button"
                onClick={() => {
                  void revoke({ data: { id: admin.id } })
                    .then(() => router.invalidate())
                    .catch((error) => setNotice({ title: "Не получилось", message: authErrorText(error) }));
                }}
              >
                Снять
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {notice ? (
        <CabinetNotice title={notice.title} message={notice.message} onClose={() => setNotice(null)} />
      ) : null}
    </section>
  );
}
