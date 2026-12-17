import { createFileRoute, Link, notFound, useRouteContext, useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { BelarusPhoneInput } from "@/components/belarus-phone-input";
import { ClubLogoField, ClubPhotoCaptions } from "@/components/club-photo-captions";
import { clubPlanOf, formatClubPlanDate } from "@/lib/clubs/plan";
import {
  CLUB_PASS_LIMIT,
  CLUB_PROMOTION_LIMIT,
  CLUB_QUESTION_LIMIT,
  constrainClubPhoneInput,
  type ClubPass,
  type ClubPromotion,
  type ClubQuestion,
} from "@/lib/clubs/rules";
import { CabinetNotice } from "@/components/cabinet";
import { SportEntityInput } from "@/components/sport-entity-input";
import { TrainerPlacesField } from "@/components/trainer-address-field";
import { ClubTrainerEditor, CLUB_TRAINER_CSS } from "@/components/club-trainers";
import { EntityPulse } from "@/components/trainer-cabinet-pulse";
import { getClubPulseFn } from "@/lib/clubs/pulse";
import { getOwnClubFn, saveClubPlanFn, saveOwnClubFn, setAdminClubStatusFn, setOwnClubStatusFn, storeClubPromotionImageFn } from "@/lib/clubs/functions";
import { listClubTrainersFn } from "@/lib/clubs/trainers";
import { CLUB_STATUS_LABEL, canOwnerPublishClub, clubRequiredIssues, type OwnClubRecord } from "@/lib/clubs/model";
import type { ClubTrainerCard } from "@/lib/clubs/trainers";
import type { TrainerCabinetPulse } from "@/lib/catalog/trainer-views";
import { BY_PHONE_COUNTRY_PREFIX } from "@/lib/auth/phone";
import { isStaff } from "@/lib/auth/roles";
import { AuthAlert, useAuthServerFn, useAuthSubmit } from "@/lib/auth/use-auth-form";
import { authErrorText } from "@/lib/auth/errors";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";
import type { TrainerPlace } from "@/lib/geo/schemas";

export const Route = createFileRoute("/me/clubs/$slug")({
  loader: async ({ params }) => {
    const club = await getOwnClubFn({ data: { slug: params.slug } });
    if (!club) throw notFound();
    const trainers = await listClubTrainersFn({ data: { slug: params.slug } });
    const pulse = await getClubPulseFn({ data: { slug: params.slug } });
    return { club, trainers, pulse };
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
  const data = Route.useLoaderData();
  return <ClubEditor club={data.club} trainers={data.trainers} pulse={data.pulse} />;
}

export function ClubEditor({
  club,
  trainers,
  pulse,
}: {
  club: OwnClubRecord;
  trainers: ClubTrainerCard[];
  pulse: TrainerCabinetPulse;
}) {
  const { user } = useRouteContext({ from: "__root__" });
  const staff = Boolean(user && isStaff(user.roles));
  const save = useAuthServerFn(saveOwnClubFn);
  const setOwnStatus = useAuthServerFn(setOwnClubStatusFn);
  const setStaffStatus = useAuthServerFn(setAdminClubStatusFn);
  const setStatus = staff ? setStaffStatus : setOwnStatus;
  const savePlan = useAuthServerFn(saveClubPlanFn);
  const router = useRouter();
  const { error, pending, run, setError, redirectTo } = useAuthSubmit();
  const [statusPending, setStatusPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState(club.name);
  const [headline, setHeadline] = useState(club.headline);
  const [alias, setAlias] = useState(club.alias);
  const [sheetLine, setSheetLine] = useState(club.sheetLine);
  const [type, setType] = useState(club.type);
  const [brandName, setBrandName] = useState(club.brandName);
  const [about, setAbout] = useState(club.about);
  const [city, setCity] = useState(club.city);
  const [places, setPlaces] = useState<TrainerPlace[]>(club.onlineOnly ? [] : club.places);
  const [onlineOnly, setOnlineOnly] = useState(club.onlineOnly);
  const [sportSlugs, setSportSlugs] = useState(club.sports.map((sport) => sport.slug));
  const [audiences, setAudiences] = useState(club.audiences);
  const [formats, setFormats] = useState(club.formats);
  const [hours, setHours] = useState(club.hours);
  const [price, setPrice] = useState(club.priceFrom?.toString() ?? "");
  const [priceLabel, setPriceLabel] = useState(club.priceLabel);
  const [promotions, setPromotions] = useState<ClubPromotion[]>(club.promotions);
  const [questions, setQuestions] = useState<ClubQuestion[]>(club.questions);
  const [planUntil, setPlanUntil] = useState(club.promotionUntil ?? "");
  const [planPending, setPlanPending] = useState(false);
  const [promoError, setPromoError] = useState("");
  const storePromotionImage = useAuthServerFn(storeClubPromotionImageFn);
  const [passes, setPasses] = useState<ClubPass[]>(club.passes);
  const savedPhones = club.contacts.filter((contact) => contact.kind === "phone").map((contact) => contact.value);
  const [phones, setPhones] = useState(
    [0, 1, 2].map((index) => savedPhones[index] ?? BY_PHONE_COUNTRY_PREFIX),
  );
  const [website, setWebsite] = useState(
    club.contacts.find((contact) => contact.kind === "website")?.value ?? "",
  );
  const [telegram, setTelegram] = useState(
    club.contacts.find((contact) => contact.kind === "telegram")?.value ?? "",
  );
  const [instagram, setInstagram] = useState(
    club.contacts.find((contact) => contact.kind === "instagram")?.value ?? "",
  );
  const [email, setEmail] = useState(
    club.contacts.find((contact) => contact.kind === "email")?.value ?? "",
  );
  const filledContacts = [
    ...phones.filter((phone) => phone.trim() && phone.trim() !== BY_PHONE_COUNTRY_PREFIX),
    website,
    telegram,
    instagram,
    email,
  ].filter((value) => value.trim());
  const issues = clubRequiredIssues({
    name,
    city,
    address: onlineOnly ? "" : (places.find((place) => place.address.trim())?.address ?? ""),
    onlineOnly,
    sports: sportSlugs,
    contacts: filledContacts,
  });

  function payload() {
    return {
      slug: club.slug,
      name,
      headline,
      alias,
      sheetLine,
      type,
      brandName,
      about,
      city,
      onlineOnly,
      places: onlineOnly ? [] : places,
      sportSlugs,
      audiences,
      formats,
      amenities: club.amenities,
      hours,
      priceFrom: price.trim() ? Number(price) : null,
      priceLabel,
      promotions,
      passes,
      questions,
      phones,
      website,
      telegram,
      instagram,
      email,
    };
  }

  function storePlan(until: string) {
    setPlanPending(true);
    setError(null);
    void savePlan({ data: { slug: club.slug, until } })
      .then(async () => {
        setPlanUntil(until);
        setNotice(until ? "Тариф «Продвижение» сохранён." : "Тариф «Базовый».");
        await router.invalidate();
      })
      .catch((caught: unknown) => setError(authErrorText(caught)))
      .finally(() => setPlanPending(false));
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
      <h2>{club.name}</h2>
      {staff ? (
        <p className="cabinet-note">
          <Link to="/admin/clubs">К списку клубов</Link>
        </p>
      ) : null}
      <EntityPulse views={pulse} contactLabel="Сайт и почта" />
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
              redirectTo(staff ? `/admin/clubs/${club.slug}` : `/me/clubs/${club.slug}`);
            },
          );
        }}
      >
        <p className="cabinet-note">
          {CLUB_STATUS_LABEL[club.status]}
          {staff ? " · сотрудник" : ` · роль: ${club.membershipRole}`}
        </p>
        <Link
          className="cabinet-form__ghost"
          to="/clubs/$slug"
          params={{ slug: club.slug }}
          target="_blank"
        >
          Открыть предпросмотр
        </Link>
        <div className="cabinet-section">
          <h3>Тариф</h3>
          <p className="cabinet-note">{clubPlanLine(club)}</p>
          {staff ? (
            <div className="cabinet-form__row">
              <label>
                <span>Оплачено до</span>
                <input type="date" value={planUntil} onChange={(event) => setPlanUntil(event.target.value)} />
              </label>
              <button
                type="button"
                className="cabinet-form__submit"
                disabled={planPending || !/^\d{4}-\d{2}-\d{2}$/.test(planUntil)}
                onClick={() => storePlan(planUntil)}
              >
                Сохранить тариф
              </button>
              {club.promotionUntil ? (
                <button
                  type="button"
                  className="cabinet-form__ghost"
                  disabled={planPending}
                  onClick={() => storePlan("")}
                >
                  Снять оплату
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="cabinet-section">
          <h3>Публикация</h3>
        {issues.length > 0 ? (
          <p className="cabinet-note">До публикации: {issues.join(" ")}</p>
        ) : (
          <p className="cabinet-note">
            Обязательные поля заполнены. Для самостоятельной публикации контакт должен совпадать с
            подтверждённым телефоном или почтой аккаунта.
          </p>
        )}
        {club.status === "declined" && !staff ? (
          <p className="cabinet-note">Клуб отклонён. Вернуть его может сотрудник.</p>
        ) : (
        <div className="cabinet-form__actions">
          {club.status !== "published" ? (
            <button
              type="button"
              className="cabinet-form__submit"
              disabled={statusPending || issues.length > 0 || (!staff && !canOwnerPublishClub(club))}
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
        )}
        </div>
        <AuthAlert message={error} />
        <div className="cabinet-section">
          <h3>Название</h3>
          <p className="cabinet-note">На плашке — название и заголовок. Внизу вторая строка про занятия. Направления стоят в одной строке с отзывами. Тип, бренд и дополнительное название на странице не пишутся.</p>
        <label>
          <span>Название</span>
          <input required value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label>
          <span>Заголовок</span>
          <input
            value={headline}
            maxLength={160}
            placeholder="Клуб единоборств, тренажёрный зал, зал бокса"
            onChange={(event) => setHeadline(event.target.value)}
          />
        </label>
        <label>
          <span>Дополнительное название</span>
          <input
            value={alias}
            maxLength={80}
            placeholder="Зал бокса, тренажёрный зал"
            onChange={(event) => setAlias(event.target.value)}
          />
        </label>
        <label>
          <span>Строка на плашке</span>
          <input
            value={sheetLine}
            maxLength={240}
            placeholder="Чуть подробнее про занятия"
            onChange={(event) => setSheetLine(event.target.value)}
          />
        </label>
        <div className="cabinet-form__row">
          <label>
            <span>Тип</span>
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
        <label>
          <span>Бренд</span>
          <input value={brandName} onChange={(event) => setBrandName(event.target.value)} />
        </label>
        <ClubLogoField slug={club.slug} logoPath={club.logoPath} />
        </div>
        <div className="cabinet-section">
          <h3>Что здесь проходит</h3>
          <p className="cabinet-note">Группы из этого блока подписаны под таблицей на вкладке «Группы и расписание». Формат и цена остаются в каталоге.</p>
        <div>
          <span className="cabinet-media__label">Для кого</span>
          <div className="cabinet-choices" role="group" aria-label="Для кого">
            {(
              [
                ["adult", "Взрослые"],
                ["kid", "Дети"],
                ["teen", "Подростки"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={audiences.includes(value) ? "is-on" : undefined}
                aria-pressed={audiences.includes(value)}
                onClick={() =>
                  setAudiences((current) =>
                    current.includes(value)
                      ? current.filter((item) => item !== value)
                      : [...current, value],
                  )
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="cabinet-media__label">Формат</span>
          <div className="cabinet-choices" role="group" aria-label="Формат занятий">
            {(
              [
                ["individual", "Индивидуально"],
                ["group", "В группе"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={formats.includes(value) ? "is-on" : undefined}
                aria-pressed={formats.includes(value)}
                onClick={() =>
                  setFormats((current) =>
                    current.includes(value)
                      ? current.filter((item) => item !== value)
                      : [...current, value],
                  )
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="cabinet-form__row">
          <label>
            <span>Цена от, BYN</span>
            <input
              type="number"
              min="1"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
          </label>
          <label>
            <span>Что указано в цене</span>
            <input
              value={priceLabel}
              onChange={(event) => setPriceLabel(event.target.value)}
              placeholder="Разовое занятие или абонемент"
            />
          </label>
        </div>
        </div>
        <div className="cabinet-section">
          <h3>Направления</h3>
          <p className="cabinet-note">Одна строка на плашке, рядом с отзывами. До двенадцати.</p>
          <SportEntityInput value={sportSlugs} onChange={setSportSlugs} max={12} />
        </div>
        <div className="cabinet-section">
          <h3>О клубе</h3>
          <p className="cabinet-note">Отдельный блок на странице. Пустой текст его скрывает.</p>
        <label>
          <span>Текст</span>
          <textarea
            rows={6}
            maxLength={4000}
            aria-label="О клубе"
            value={about}
            onChange={(event) => setAbout(event.target.value)}
            placeholder="Чем клуб полезен посетителю, чего ожидать от занятий"
          />
        </label>
        <p className="cabinet-note" aria-live="polite">{about.length} из 4000</p>
        </div>
        <div className="cabinet-section cabinet-section--place">
          <h3>Адрес и контакты</h3>
          <p className="cabinet-note">Колонка справа: адрес, время работы и способы связи.</p>
          <TrainerPlacesField
            city={city}
            places={places}
            cityRequired={!onlineOnly}
            onChange={(next) => {
              if (next.city !== undefined) setCity(next.city);
              if (next.places !== undefined) setPlaces(next.places);
            }}
          />
          <div className="cabinet-choices" role="group" aria-label="Формат места">
            <button
              type="button"
              className={onlineOnly ? "is-on" : undefined}
              aria-pressed={onlineOnly}
              onClick={() => setOnlineOnly((value) => !value)}
            >
              Только онлайн
            </button>
          </div>
          <label>
            <span>Время работы</span>
            <span className="cabinet-note">Из этих строк собирается таблица на вкладке «Группы и расписание».</span>
            <textarea
              rows={3}
              value={hours}
              onChange={(event) => setHours(event.target.value)}
              placeholder="Пн–вс, 7:00–23:00"
            />
          </label>
        </div>
        <div className="cabinet-section">
          <h3>Акции</h3>
          <p className="cabinet-note">На публичной странице видны, пока оплачено «Продвижение».</p>
          {promotions.map((item, index) => (
            <div key={item.id} className="cabinet-form__row">
              <label>
                <span>Название</span>
                <input
                  value={item.title}
                  maxLength={80}
                  onChange={(event) =>
                    setPromotions((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, title: event.target.value } : row,
                      ),
                    )
                  }
                />
              </label>
              <label>
                <span>Текст</span>
                <input
                  value={item.text}
                  maxLength={240}
                  onChange={(event) =>
                    setPromotions((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, text: event.target.value } : row,
                      ),
                    )
                  }
                />
              </label>
              <label>
                <span>Изображение</span>
                <small className="cabinet-note">Широкое фото 1200×630. На карточке края обрезаются. Файл до 2 МБ.</small>
                {item.image ? (
                  <img
                    src={item.image}
                    alt=""
                    style={{ width: "100%", height: 120, objectFit: "cover", borderRadius: 12 }}
                  />
                ) : null}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  style={{ minHeight: 44 }}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    if (file.size > 2_000_000) {
                      setPromoError("Фото больше 2 МБ.");
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = () => {
                      const image = typeof reader.result === "string" ? reader.result : "";
                      setPromoError("");
                      void storePromotionImage({ data: { slug: club.slug, image } })
                        .then((stored) => {
                          setPromotions((rows) =>
                            rows.map((row, rowIndex) =>
                              rowIndex === index ? { ...row, image: stored.path } : row,
                            ),
                          );
                        })
                        .catch((error: unknown) => setPromoError(authErrorText(error)));
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
              <label>
                <span>До</span>
                <input
                  type="date"
                  value={item.until}
                  onChange={(event) =>
                    setPromotions((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, until: event.target.value } : row,
                      ),
                    )
                  }
                />
              </label>
              <button
                type="button"
                className="cabinet-form__ghost"
                onClick={() => setPromotions((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}
              >
                Убрать
              </button>
            </div>
          ))}
          {promoError ? <p className="cabinet-note">{promoError}</p> : null}
          {promotions.length < CLUB_PROMOTION_LIMIT ? (
            <button
              type="button"
              className="cabinet-form__ghost"
              onClick={() =>
                setPromotions((rows) => [
                  ...rows,
                  { id: crypto.randomUUID(), title: "", text: "", until: "", image: "" },
                ])
              }
            >
              Добавить акцию
            </button>
          ) : null}
        </div>
        <div className="cabinet-section">
          <h3>Вопросы и ответы</h3>
          <p className="cabinet-note">Блок на публичной странице виден, пока оплачено «Продвижение».</p>
          {questions.map((item, index) => (
            <div key={item.id} className="cabinet-form__row">
              <label>
                <span>Вопрос</span>
                <input
                  value={item.question}
                  maxLength={120}
                  onChange={(event) =>
                    setQuestions((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, question: event.target.value } : row,
                      ),
                    )
                  }
                />
              </label>
              <label>
                <span>Ответ</span>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={item.answer}
                  onChange={(event) =>
                    setQuestions((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, answer: event.target.value } : row,
                      ),
                    )
                  }
                />
              </label>
              <button
                type="button"
                className="cabinet-form__ghost"
                onClick={() => setQuestions((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}
              >
                Убрать
              </button>
            </div>
          ))}
          {questions.length < CLUB_QUESTION_LIMIT ? (
            <button
              type="button"
              className="cabinet-form__ghost"
              onClick={() =>
                setQuestions((rows) => [...rows, { id: crypto.randomUUID(), question: "", answer: "" }])
              }
            >
              Добавить вопрос
            </button>
          ) : null}
        </div>
        <div className="cabinet-section">
          <h3>Абонементы и цены</h3>
          <p className="cabinet-note">Блок под фотографиями. Пустой список на странице не показывается.</p>
          {passes.map((item, index) => (
            <div key={item.id} className="cabinet-form__row">
              <label>
                <span>Цена, BYN</span>
                <input
                  value={item.price}
                  maxLength={40}
                  onChange={(event) =>
                    setPasses((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, price: event.target.value } : row,
                      ),
                    )
                  }
                />
              </label>
              <label>
                <span>Длительность</span>
                <input
                  value={item.period}
                  maxLength={40}
                  onChange={(event) =>
                    setPasses((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index
                          ? {
                              ...row,
                              period: event.target.value,
                              title: row.title.trim() ? row.title : event.target.value,
                            }
                          : row,
                      ),
                    )
                  }
                />
              </label>
              <label>
                <span>Описание</span>
                <input
                  value={item.note}
                  maxLength={240}
                  placeholder="Что входит. Старая цена: Было 240 BYN"
                  onChange={(event) =>
                    setPasses((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, note: event.target.value } : row,
                      ),
                    )
                  }
                />
              </label>
              <button
                type="button"
                className={item.featured ? "club-pass-flag is-on" : "club-pass-flag"}
                aria-pressed={item.featured}
                onClick={() =>
                  setPasses((rows) =>
                    rows.map((row, rowIndex) =>
                      rowIndex === index ? { ...row, featured: !row.featured } : row,
                    ),
                  )
                }
              >
                Рекомендуем
              </button>
              <button
                type="button"
                className="cabinet-form__ghost"
                onClick={() => setPasses((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}
              >
                Убрать
              </button>
            </div>
          ))}
          {passes.length < CLUB_PASS_LIMIT ? (
            <button
              type="button"
              className="cabinet-form__ghost"
              onClick={() =>
                setPasses((rows) => [
                  ...rows,
                  { id: crypto.randomUUID(), title: "", price: "", period: "", note: "", featured: false },
                ])
              }
            >
              Добавить абонемент
            </button>
          ) : null}
        </div>
        <div className="cabinet-section">
          <h3>Фото</h3>
          <p className="cabinet-note">Широкое фото 21:9, лучше 1600×690. Первое становится шапкой страницы. Подпись видна в окне просмотра.</p>
          <ClubPhotoCaptions slug={club.slug} photos={club.photos} />
        </div>
        <div className="cabinet-section">
          <h3>Способы связи</h3>
          <p className="cabinet-note">Телефоны, сайт, Telegram, Instagram и почта в колонке «Адрес и контакты».</p>
          {phones.map((phone, index) => (
            <label key={index}>
              <span>Телефон {index + 1}</span>
              <BelarusPhoneInput
                value={phone}
                constrain={constrainClubPhoneInput}
                onValue={(value) =>
                  setPhones((current) => current.map((item, itemIndex) => (itemIndex === index ? value : item)))
                }
              />
            </label>
          ))}
          <label>
            <span>Сайт</span>
            <input
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
              placeholder="https://"
            />
          </label>
          <label>
            <span>Telegram</span>
            <input
              value={telegram}
              onChange={(event) => setTelegram(event.target.value)}
              placeholder="@имя или https://t.me/…"
            />
          </label>
          <label>
            <span>Instagram</span>
            <input
              value={instagram}
              onChange={(event) => setInstagram(event.target.value)}
              placeholder="https://www.instagram.com/…"
            />
          </label>
          <label>
            <span>E-mail</span>
            <input
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="club@example.com"
            />
          </label>
        </div>
        <button className="cabinet-form__submit" type="submit" disabled={pending}>
          {pending ? "Сохраняем…" : "Сохранить изменения"}
        </button>
      </form>
      {notice ? (
        <CabinetNotice title="Готово" message={notice} onClose={() => setNotice(null)} />
      ) : null}
      {club.membershipRole === "editor" ? null : (
        <div className="cabinet-section">
          <style dangerouslySetInnerHTML={{ __html: CLUB_TRAINER_CSS }} />
          <h3>Тренеры {club.name}</h3>
          <p className="cabinet-note">Лента под вкладками «Абонементы и цены» и «Группы и расписание». Статьи этих тренеров попадают на страницу сами, когда статья опубликована.</p>
          <ClubTrainerEditor slug={club.slug} trainers={trainers} />
        </div>
      )}
      <div className="cabinet-section">
        <h3>Отзывы</h3>
        <p className="cabinet-note">
          Отзывы пишут посетители. Оценка в плашке считается по ним. Сотрудник проверяет текст в разделе «Отзывы».
        </p>
      </div>
    </section>
  );
}

function clubPlanLine(club: OwnClubRecord): string {
  const until = club.promotionUntil;
  if (clubPlanOf(until) === "promotion" && until) {
    return `Тариф «Продвижение», оплачено до ${formatClubPlanDate(until)}.`;
  }
  if (until) return `Тариф «Базовый». Оплата до ${formatClubPlanDate(until)} закончилась.`;
  return "Тариф «Базовый».";
}
