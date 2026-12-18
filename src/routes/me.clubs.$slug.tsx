import {
  createFileRoute,
  Link,
  notFound,
  Outlet,
  useRouteContext,
  useRouter,
} from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { BelarusPhoneInput } from "@/components/belarus-phone-input";
import { ClubLogoField, ClubPhotoCaptions } from "@/components/club-photo-captions";
import { clubMayWrite, type ClubWriter } from "@/lib/clubs/entity";
import { CLUB_QUESTION_LIMIT, constrainClubPhoneInput, type ClubPass, type ClubQuestion } from "@/lib/clubs/rules";
import { CabinetModal, CabinetNotice } from "@/components/cabinet";
import { ReviewEditor } from "@/components/review-editor";
import { reviewTextLength } from "@/lib/catalog/review-html";
import { ClubPassEditor } from "@/components/club-pass-editor";
import { ClubTrainerAddLink } from "@/components/club-trainer-pages";
import { SportEntityInput } from "@/components/sport-entity-input";
import { TrainerPlacesField } from "@/components/trainer-address-field";
import {
  getOwnClubFn,
  saveOwnClubFn,
  setAdminClubStatusFn,
  setOwnClubStatusFn,
} from "@/lib/clubs/functions";
import { listClubTrainersFn, type ClubTrainerCard } from "@/lib/clubs/trainers";
import { canOwnerPublishClub, clubRequiredIssues, type OwnClubRecord } from "@/lib/clubs/model";
import { BY_PHONE_COUNTRY_PREFIX } from "@/lib/auth/phone";
import { isStaff } from "@/lib/auth/roles";
import { AuthAlert, useAuthServerFn, useAuthSubmit } from "@/lib/auth/use-auth-form";
import { authErrorText } from "@/lib/auth/errors";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";
import type { TrainerPlace } from "@/lib/geo/schemas";

const CLUB_PAGE_BADGE = {
  draft: "Не опубликована",
  published: "Опубликована",
  hidden: "Скрыта",
  archived: "Снята с публикации",
  declined: "Отклонён",
} as const;

const CLUB_PAGE_MODE = {
  published: "Опубликована",
  hidden: "Скрыта",
  archived: "Снята с публикации",
} as const;

export const Route = createFileRoute("/me/clubs/$slug")({
  loader: async ({ params }) => {
    const club = await getOwnClubFn({ data: { slug: params.slug } });
    if (!club) throw notFound();
    const trainers = await listClubTrainersFn({ data: { slug: params.slug } });
    return { club, trainers };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.club.name ?? "Клуб"} · редактирование · trenio.by` },
      NOINDEX_FOLLOW,
    ],
  }),
  component: () => <Outlet />,
});

export function ClubEditor({
  club,
  trainers,
}: {
  club: OwnClubRecord;
  trainers: ClubTrainerCard[];
}) {
  const { user } = useRouteContext({ from: "__root__" });
  const staff = Boolean(user && isStaff(user.roles));
  const writer: ClubWriter = staff ? "staff" : club.membershipRole;
  const mayPublish = clubMayWrite(writer, "status");
  const mayOpenTrainers = clubMayWrite(writer, "trainers");
  const save = useAuthServerFn(saveOwnClubFn);
  const setOwnStatus = useAuthServerFn(setOwnClubStatusFn);
  const setStaffStatus = useAuthServerFn(setAdminClubStatusFn);
  const setStatus = staff ? setStaffStatus : setOwnStatus;
  const router = useRouter();
  const { error, setError } = useAuthSubmit();
  const [statusPending, setStatusPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState(club.name);
  const [headline, setHeadline] = useState(club.headline);
  const [about, setAbout] = useState(club.about);
  const [asked, setAsked] = useState<"published" | "hidden" | "archived" | null>(null);
  const [city, setCity] = useState(club.city);
  const [places, setPlaces] = useState<TrainerPlace[]>(club.onlineOnly ? [] : club.places);
  const [onlineOnly, setOnlineOnly] = useState(club.onlineOnly);
  const [sportSlugs, setSportSlugs] = useState(club.sports.map((sport) => sport.slug));
  const [audiences, setAudiences] = useState(club.audiences);
  const [formats, setFormats] = useState(club.formats);
  const [hours, setHours] = useState(club.hours);
  const [questions, setQuestions] = useState<ClubQuestion[]>(club.questions);
  const [passes, setPasses] = useState<ClubPass[]>(club.passes);
  const savedPhones = club.contacts
    .filter((contact) => contact.kind === "phone")
    .map((contact) => contact.value);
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
      alias: club.alias,
      sheetLine: club.sheetLine,
      type: club.type,
      brandName: club.brandName,
      about,
      city,
      onlineOnly,
      places: onlineOnly ? [] : places,
      sportSlugs,
      audiences,
      formats,
      amenities: club.amenities,
      hours,
      priceFrom: club.priceFrom,
      priceLabel: club.priceLabel,
      promotions: club.promotions,
      passes,
      questions,
      phones,
      website,
      telegram,
      instagram,
      email,
    };
  }

  const draftRef = useRef(payload());
  const savedKey = useRef<string | null>(null);
  draftRef.current = payload();
  if (savedKey.current === null) savedKey.current = JSON.stringify(draftRef.current);
  const saveRef = useRef(save);
  saveRef.current = save;
  const chain = useRef(Promise.resolve());
  const [tick, setTick] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveNote, setSaveNote] = useState("");

  function touch() {
    setTick((value) => value + 1);
  }

  useEffect(() => {
    if (tick === 0) return;
    chain.current = chain.current.then(async () => {
      const data = draftRef.current;
      const key = JSON.stringify(data);
      if (key === savedKey.current) return;
      setSaveState("saving");
      setSaveNote("Сохраняем…");
      setError(null);
      try {
        await saveRef.current({ data });
      } catch (reason: unknown) {
        setSaveState("error");
        setSaveNote(authErrorText(reason) || "Не сохранилось.");
        setError(authErrorText(reason));
        return;
      }
      savedKey.current = key;
      setSaveState("saved");
      setSaveNote("Сохранено");
    });
  }, [setError, tick]);

  useEffect(() => {
    if (saveState !== "saved") return;
    const timer = window.setTimeout(() => setSaveState("idle"), 3200);
    return () => window.clearTimeout(timer);
  }, [saveState]);

  useEffect(() => {
    if (!asked) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !statusPending) setAsked(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [asked, statusPending]);

  function changeStatus(status: "published" | "hidden" | "archived" | "draft" | "declined") {
    setStatusPending(true);
    setError(null);
    void setStatus({ data: { slug: club.slug, status } })
      .then(async () => {
        setAsked(null);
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

  function askStatus(status: "published" | "hidden" | "archived") {
    if (statusPending || status === club.status) return;
    if (status === "published" && (issues.length > 0 || (!staff && !canOwnerPublishClub(club)))) return;
    setError(null);
    setAsked(status);
  }

  return (
    <section className="cabinet-card">
      <h2>{club.name}</h2>
      {saveState === "idle" ? null : (
        <p
          className={
            saveState === "saved"
              ? "club-save-status is-saved"
              : saveState === "error"
                ? "club-save-status is-error"
                : "club-save-status"
          }
          role="status"
          aria-live="polite"
        >
          {saveNote}
        </p>
      )}
      {staff ? (
        <p className="cabinet-note">
          <Link to="/admin/clubs">К списку клубов</Link>
        </p>
      ) : null}
      <form
        className="cabinet-form club-sheet"
        onSubmit={(event) => {
          event.preventDefault();
          touch();
        }}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (next instanceof Node && event.currentTarget.contains(next)) {
            const field = event.target;
            if (
              field instanceof HTMLInputElement ||
              field instanceof HTMLTextAreaElement ||
              (field instanceof HTMLElement && field.isContentEditable)
            ) {
              touch();
            }
            return;
          }
          touch();
        }}
      >
        <Link
          className="cabinet-form__ghost"
          to="/clubs/$slug"
          params={{ slug: club.slug }}
          target="_blank"
        >
          Открыть предпросмотр
        </Link>
        <div id="club-publish" className="cabinet-section">
          <div className="cabinet-page-status">
            <h3>Публикация</h3>
            <span className={`cabinet-status cabinet-status--${club.status}`}>{CLUB_PAGE_BADGE[club.status]}</span>
          </div>
          {!mayPublish ? (
            <p className="cabinet-note">Публикацию меняет владелец клуба.</p>
          ) : club.status === "declined" && !staff ? (
            <p className="cabinet-note">Клуб отклонён. Вернуть его может сотрудник.</p>
          ) : (
            <fieldset className="publish-pick" disabled={statusPending}>
              <legend>Режим страницы</legend>
              <div className="publish-pick__row" role="group" aria-label="Режим страницы">
                {(Object.keys(CLUB_PAGE_MODE) as Array<keyof typeof CLUB_PAGE_MODE>).map((mode) => {
                  const on = club.status === mode;
                  return (
                    <label key={mode} className={`publish-pick__option is-${mode}${on ? " is-on" : ""}`}>
                      <input type="checkbox" checked={on} onChange={() => askStatus(mode)} />
                      <span className="publish-pick__box" aria-hidden="true" />
                      <span>{CLUB_PAGE_MODE[mode]}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
          {mayPublish && issues.length > 0 ? <p className="cabinet-note">До публикации: {issues.join(" ")}</p> : null}
          {mayPublish && !staff && !canOwnerPublishClub(club) ? (
            <p className="cabinet-note">Чтобы опубликовать, подтвердите хотя бы один контакт.</p>
          ) : null}
          {staff && club.status !== "declined" ? (
            <button type="button" className="cabinet-form__ghost" disabled={statusPending} onClick={() => changeStatus("declined")}>
              Отклонить
            </button>
          ) : null}
          {asked ? (
            <CabinetModal onClick={() => { if (!statusPending) setAsked(null); }}>
              <div className="cabinet-modal__card" role="dialog" aria-modal="true" aria-labelledby="club-status-title" onClick={(event) => event.stopPropagation()}>
                <h2 id="club-status-title">Сохранить статус?</h2>
                <p>
                  Страница станет «{CLUB_PAGE_MODE[asked]}». В каталоге она {asked === "published" ? "будет видна" : "не будет видна"}.
                </p>
                <div className="cabinet-modal__actions">
                  <button type="button" onClick={() => changeStatus(asked)} disabled={statusPending}>
                    {statusPending ? "Сохранение…" : "Сохранить"}
                  </button>
                  <button type="button" className="cabinet-form__ghost" onClick={() => setAsked(null)} disabled={statusPending}>
                    Отмена
                  </button>
                </div>
              </div>
            </CabinetModal>
          ) : null}
        </div>
        <AuthAlert message={error} />
        <div id="club-photos" className="cabinet-section">
          <h3>Фото</h3>
          <ClubPhotoCaptions slug={club.slug} photos={club.photos} />
        </div>
        <div id="club-name" className="cabinet-section">
          <h3>Название</h3>
          <ClubLogoField slug={club.slug} logoPath={club.logoPath} />
          <label>
            <span>Название</span>
            <input required value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label>
            <span>Заголовок</span>
            <input
              value={headline}
              maxLength={160}
              onChange={(event) => setHeadline(event.target.value)}
            />
          </label>
          <div>
            <span className="cabinet-media__label">Направления</span>
            <SportEntityInput
              value={sportSlugs}
              max={12}
              onChange={(next) => {
                setSportSlugs(next);
                touch();
              }}
            />
          </div>
        </div>
        <div id="club-about" className="cabinet-section">
          <h3>О нас</h3>
          <ReviewEditor
            value={about}
            placeholder="Расскажите о клубе"
            invalid={reviewTextLength(about) > 4000}
            onChange={(html) => setAbout(html)}
          />
          <p className="cabinet-note" aria-live="polite">
            {reviewTextLength(about)} из 4000
          </p>
        </div>
        {mayOpenTrainers || trainers.length > 0 ? (
          <div id="club-trainers" className="cabinet-section">
            <h3>Наши тренеры</h3>
            {mayOpenTrainers ? <ClubTrainerAddLink home={staff ? "admin" : "me"} slug={club.slug} /> : null}
            {trainers.length > 0 ? (
              <ul className="club-trainer-tags">
                {trainers.map((trainer) => (
                  <li key={trainer.id}>
                    {mayOpenTrainers && staff ? (
                      <Link
                        to="/admin/clubs/$slug/trainers/$trainerSlug"
                        params={{ slug: club.slug, trainerSlug: trainer.slug }}
                      >
                        {trainer.name}
                      </Link>
                    ) : mayOpenTrainers ? (
                      <Link
                        to="/me/clubs/$slug/trainers/$trainerSlug"
                        params={{ slug: club.slug, trainerSlug: trainer.slug }}
                      >
                        {trainer.name}
                      </Link>
                    ) : (
                      <span>{trainer.name}</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        <div id="club-passes" className="cabinet-section">
          <h3>Абонементы и цены</h3>
          <ClubPassEditor
            passes={passes}
            onChange={setPasses}
            onCommit={touch}
          />
        </div>
        <div id="club-schedule" className="cabinet-section">
          <h3>Группы и расписание</h3>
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
                  onClick={() => {
                    setAudiences((current) =>
                      current.includes(value)
                        ? current.filter((item) => item !== value)
                        : [...current, value],
                    );
                    touch();
                  }}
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
                  onClick={() => {
                    setFormats((current) =>
                      current.includes(value)
                        ? current.filter((item) => item !== value)
                        : [...current, value],
                    );
                    touch();
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div id="club-questions" className="cabinet-section">
          <h3>Вопросы и ответы</h3>
          {questions.map((item, index) => (
            <div key={item.id} className="club-repeat">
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
              <div className="club-repeat__actions">
                <button
                  type="button"
                  className="cabinet-form__ghost"
                  onClick={() => {
                    setQuestions((rows) => rows.filter((_, rowIndex) => rowIndex !== index));
                    touch();
                  }}
                >
                  Убрать
                </button>
              </div>
            </div>
          ))}
          {questions.length < CLUB_QUESTION_LIMIT ? (
            <button
              type="button"
              className="cabinet-form__ghost"
              onClick={() => {
                setQuestions((rows) => [
                  ...rows,
                  { id: crypto.randomUUID(), question: "", answer: "" },
                ]);
                touch();
              }}
            >
              Добавить вопрос
            </button>
          ) : null}
        </div>
        <div id="club-place" className="cabinet-section">
          <h3>Адрес и контакты</h3>
          <TrainerPlacesField
            city={city}
            places={places}
            cityRequired={!onlineOnly}
            onChange={(next) => {
              if (next.city !== undefined) setCity(next.city);
              if (next.places !== undefined) setPlaces(next.places);
              if (next.city === "" && next.places === undefined) return;
              touch();
            }}
          />
          <div className="cabinet-choices" role="group" aria-label="Формат места">
            <button
              type="button"
              className={onlineOnly ? "is-on" : undefined}
              aria-pressed={onlineOnly}
              onClick={() => {
                setOnlineOnly((value) => !value);
                touch();
              }}
            >
              Только онлайн
            </button>
          </div>
          <label>
            <span>Время работы</span>
            <textarea
              rows={3}
              value={hours}
              onChange={(event) => setHours(event.target.value)}
              placeholder="Пн–вс, 7:00–23:00"
            />
          </label>
          {phones.map((phone, index) => (
            <label key={index}>
              <span>Телефон {index + 1}</span>
              <BelarusPhoneInput
                value={phone}
                constrain={constrainClubPhoneInput}
                onValue={(value) =>
                  setPhones((current) =>
                    current.map((item, itemIndex) => (itemIndex === index ? value : item)),
                  )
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
      </form>
      {notice ? (
        <CabinetNotice title="Готово" message={notice} onClose={() => setNotice(null)} />
      ) : null}
    </section>
  );
}
