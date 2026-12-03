import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { BelarusPhoneInput } from "@/components/belarus-phone-input";
import { CabinetNotice } from "@/components/cabinet";
import { SportEntityInput } from "@/components/sport-entity-input";
import { TrainerPlacesField } from "@/components/trainer-address-field";
import { getOwnClubFn, saveOwnClubFn, setOwnClubStatusFn } from "@/lib/clubs/functions";
import { CLUB_STATUS_LABEL, clubRequiredIssues } from "@/lib/clubs/model";
import { BY_PHONE_COUNTRY_PREFIX } from "@/lib/auth/phone";
import { AuthAlert, useAuthServerFn, useAuthSubmit } from "@/lib/auth/use-auth-form";
import { authErrorText } from "@/lib/auth/errors";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";
import type { TrainerPlace } from "@/lib/geo/schemas";

export const Route = createFileRoute("/me/clubs/$slug")({
  loader: async ({ params }) => {
    const club = await getOwnClubFn({ data: { slug: params.slug } });
    if (!club) throw notFound();
    return { club };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.club.name ?? "Клуб"} · редактирование · trenio.by` },
      NOINDEX_FOLLOW,
    ],
  }),
  component: EditClubPage,
});

function EditClubPage() {
  const { club } = Route.useLoaderData();
  const save = useAuthServerFn(saveOwnClubFn);
  const setStatus = useAuthServerFn(setOwnClubStatusFn);
  const router = useRouter();
  const { error, pending, run, setError, redirectTo } = useAuthSubmit();
  const [statusPending, setStatusPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState(club.name);
  const [type, setType] = useState(club.type);
  const [brandName, setBrandName] = useState(club.brandName);
  const [about, setAbout] = useState(club.about);
  const [city, setCity] = useState(club.city);
  const [places, setPlaces] = useState<TrainerPlace[]>(
    club.onlineOnly
      ? []
      : [
          {
            city: club.city,
            district: club.district,
            address: club.address,
            lat: club.addressLat,
            lng: club.addressLng,
            geocodeStatus: club.geocodeStatus as TrainerPlace["geocodeStatus"],
          },
        ],
  );
  const [onlineOnly, setOnlineOnly] = useState(club.onlineOnly);
  const [sportSlugs, setSportSlugs] = useState(club.sports.map((sport) => sport.slug));
  const [audiences, setAudiences] = useState(club.audiences);
  const [formats, setFormats] = useState(club.formats);
  const [amenities, setAmenities] = useState(club.amenities.join(", "));
  const [hours, setHours] = useState(club.hours);
  const [price, setPrice] = useState(club.priceFrom?.toString() ?? "");
  const [priceLabel, setPriceLabel] = useState(club.priceLabel);
  const [contactKind, setContactKind] = useState(club.contacts[0]?.kind ?? "phone");
  const [contactValue, setContactValue] = useState(
    club.contacts[0]?.value ?? BY_PHONE_COUNTRY_PREFIX,
  );
  const issues = clubRequiredIssues({
    name,
    city,
    address: onlineOnly ? "" : (places[0]?.address ?? ""),
    onlineOnly,
    sports: sportSlugs,
    contacts: [contactValue],
  });

  function payload() {
    const place = places[0];
    return {
      slug: club.slug,
      name,
      type,
      brandName,
      about,
      city,
      district: onlineOnly ? "" : (place?.district ?? ""),
      address: onlineOnly ? "" : (place?.address ?? ""),
      addressLat: onlineOnly ? null : (place?.lat ?? null),
      addressLng: onlineOnly ? null : (place?.lng ?? null),
      geocodeStatus: onlineOnly ? null : (place?.geocodeStatus ?? null),
      onlineOnly,
      sportSlugs,
      audiences,
      formats,
      amenities: amenities
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
      hours,
      priceFrom: price.trim() ? Number(price) : null,
      priceLabel,
      contactKind,
      contactValue,
    };
  }

  function changeStatus(status: "published" | "hidden" | "archived" | "draft") {
    setStatusPending(true);
    setError(null);
    void setStatus({ data: { slug: club.slug, status } })
      .then(async () => {
        setNotice(
          status === "published"
            ? "Клуб опубликован и появился в каталоге."
            : "Статус клуба обновлён.",
        );
        await router.invalidate();
      })
      .catch((reason: unknown) => setError(authErrorText(reason)))
      .finally(() => setStatusPending(false));
  }

  return (
    <section className="cabinet-card">
      <div className="cabinet-card__head">
        <div>
          <h1>{club.name}</h1>
          <p className="cabinet-note">
            {CLUB_STATUS_LABEL[club.status]} · роль: {club.membershipRole}
          </p>
        </div>
        <Link
          className="cabinet-form__ghost"
          to="/clubs/$slug"
          params={{ slug: club.slug }}
          target="_blank"
        >
          Открыть предпросмотр
        </Link>
      </div>
      <div className="cabinet-section">
        <h2>Публикация</h2>
        {issues.length > 0 ? (
          <p className="cabinet-note">До публикации: {issues.join(" ")}</p>
        ) : (
          <p className="cabinet-note">
            Обязательные поля заполнены. Для самостоятельной публикации контакт должен совпадать с
            подтверждённым телефоном или почтой аккаунта.
          </p>
        )}
        <div className="cabinet-form__actions">
          {club.status !== "published" ? (
            <button
              type="button"
              className="cabinet-form__submit"
              disabled={statusPending || issues.length > 0}
              onClick={() => changeStatus("published")}
            >
              Опубликовать
            </button>
          ) : null}
          {club.status === "published" ? (
            <button
              type="button"
              className="cabinet-form__ghost"
              disabled={statusPending}
              onClick={() => changeStatus("hidden")}
            >
              Скрыть
            </button>
          ) : null}
          {club.status !== "archived" ? (
            <button
              type="button"
              className="cabinet-form__ghost"
              disabled={statusPending}
              onClick={() => changeStatus("archived")}
            >
              Снять с публикации
            </button>
          ) : null}
          {club.status === "archived" || club.status === "hidden" ? (
            <button
              type="button"
              className="cabinet-form__ghost"
              disabled={statusPending}
              onClick={() => changeStatus("draft")}
            >
              Вернуть в черновики
            </button>
          ) : null}
        </div>
      </div>
      <form
        className="cabinet-form"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          void run(
            () => save({ data: payload() }),
            async () => {
              setNotice("Изменения сохранены.");
              await router.invalidate();
              redirectTo(`/me/clubs/${club.slug}`);
            },
          );
        }}
      >
        <AuthAlert message={error} />
        <div className="join-names">
          <label className="auth-field">
            <span className="auth-field__label">Название</span>
            <input required value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="auth-field">
            <span className="auth-field__label">Тип</span>
            <select value={type} onChange={(event) => setType(event.target.value as typeof type)}>
              <option value="club">Клуб</option>
              <option value="studio">Студия</option>
              <option value="section">Секция</option>
              <option value="gym">Зал</option>
              <option value="school">Школа</option>
              <option value="pool">Бассейн</option>
              <option value="shared_space">Общее пространство</option>
            </select>
          </label>
        </div>
        <label className="auth-field">
          <span className="auth-field__label">Бренд</span>
          <input value={brandName} onChange={(event) => setBrandName(event.target.value)} />
        </label>
        <label className="auth-field">
          <span className="auth-field__label">О клубе</span>
          <textarea
            rows={6}
            maxLength={8000}
            value={about}
            onChange={(event) => setAbout(event.target.value)}
            placeholder="Чем клуб полезен посетителю, чего ожидать от занятий"
          />
        </label>
        <div className="cabinet-section">
          <TrainerPlacesField
            city={city}
            places={places}
            cityRequired={!onlineOnly}
            onChange={(next) => {
              if (next.city !== undefined) setCity(next.city);
              if (next.places !== undefined) setPlaces(next.places);
            }}
          />
          <label className="auth-check">
            <input
              type="checkbox"
              checked={onlineOnly}
              onChange={(event) => setOnlineOnly(event.target.checked)}
            />
            <span>Клуб работает только онлайн</span>
          </label>
        </div>
        <div className="cabinet-section">
          <span className="auth-field__label">Направления</span>
          <SportEntityInput value={sportSlugs} onChange={setSportSlugs} />
        </div>
        <div className="cabinet-section">
          <span className="auth-field__label">Для кого</span>
          <div className="auth-check">
            {(
              [
                ["adult", "Взрослые"],
                ["kid", "Дети"],
                ["teen", "Подростки"],
              ] as const
            ).map(([value, label]) => (
              <label key={value}>
                <input
                  type="checkbox"
                  checked={audiences.includes(value)}
                  onChange={(event) =>
                    setAudiences((current) =>
                      event.target.checked
                        ? [...current, value]
                        : current.filter((item) => item !== value),
                    )
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="cabinet-section">
          <span className="auth-field__label">Формат</span>
          <div className="auth-check">
            {(
              [
                ["individual", "Индивидуально"],
                ["group", "В группе"],
              ] as const
            ).map(([value, label]) => (
              <label key={value}>
                <input
                  type="checkbox"
                  checked={formats.includes(value)}
                  onChange={(event) =>
                    setFormats((current) =>
                      event.target.checked
                        ? [...current, value]
                        : current.filter((item) => item !== value),
                    )
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
        <label className="auth-field">
          <span className="auth-field__label">
            Инфраструктура <small>через запятую</small>
          </span>
          <input
            value={amenities}
            onChange={(event) => setAmenities(event.target.value)}
            placeholder="Душ, парковка, раздевалка"
          />
        </label>
        <label className="auth-field">
          <span className="auth-field__label">Режим работы</span>
          <textarea
            rows={3}
            value={hours}
            onChange={(event) => setHours(event.target.value)}
            placeholder="Пн–вс, 7:00–23:00"
          />
        </label>
        <div className="join-names">
          <label className="auth-field">
            <span className="auth-field__label">Цена от, BYN</span>
            <input
              type="number"
              min="1"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
          </label>
          <label className="auth-field">
            <span className="auth-field__label">Что указано в цене</span>
            <input
              value={priceLabel}
              onChange={(event) => setPriceLabel(event.target.value)}
              placeholder="Разовое занятие или абонемент"
            />
          </label>
        </div>
        <div className="join-names">
          <label className="auth-field">
            <span className="auth-field__label">Способ записи</span>
            <select
              value={contactKind}
              onChange={(event) => {
                const kind = event.target.value as typeof contactKind;
                setContactKind(kind);
                setContactValue(kind === "phone" ? BY_PHONE_COUNTRY_PREFIX : "");
              }}
            >
              <option value="phone">Телефон</option>
              <option value="telegram">Telegram</option>
              <option value="instagram">Instagram</option>
              <option value="website">Сайт</option>
              <option value="email">E-mail</option>
            </select>
          </label>
          <label className="auth-field">
            <span className="auth-field__label">Контакт</span>
            {contactKind === "phone" ? (
              <BelarusPhoneInput value={contactValue} onValue={setContactValue} />
            ) : (
              <input
                value={contactValue}
                onChange={(event) => setContactValue(event.target.value)}
              />
            )}
          </label>
        </div>
        <button className="cabinet-form__submit" type="submit" disabled={pending}>
          {pending ? "Сохраняем…" : "Сохранить изменения"}
        </button>
      </form>
      {notice ? (
        <CabinetNotice title="Готово" message={notice} onClose={() => setNotice(null)} />
      ) : null}
    </section>
  );
}
