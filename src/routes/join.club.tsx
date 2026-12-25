import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { AuthStyles } from "@/components/auth-styles";
import { BelarusPhoneInput } from "@/components/belarus-phone-input";
import { constrainClubPhoneInput, MAX_CLUB_SPORTS } from "@/lib/clubs/rules";
import { CabinetNotice, CabinetStyles } from "@/components/cabinet";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { SportEntityInput } from "@/components/sport-entity-input";
import { TrainerPlacesField } from "@/components/trainer-address-field";
import { checkClubNickFn, createClubDraftFn } from "@/lib/clubs/functions";
import { hasAnyRole, isStaff } from "@/lib/auth/roles";
import { clubNick, clubNickFromPlace, clubNickIssue, CLUB_NAME_MAX, CLUB_NICK_MAX } from "@/lib/clubs/model";
import { BY_PHONE_COUNTRY_PREFIX } from "@/lib/auth/phone";
import { useAuthServerFn, useAuthSubmit, AuthAlert } from "@/lib/auth/use-auth-form";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";
import type { TrainerPlace } from "@/lib/geo/schemas";

export const Route = createFileRoute("/join/club")({
  beforeLoad: ({ context }) => {
    if (!context.user) throw redirect({ to: "/auth/login", search: { redirect: "/join/club" } });
    if (isStaff(context.user.roles)) throw redirect({ to: "/admin/clubs/new" });
    if (hasAnyRole(context.user.roles, ["club"])) throw redirect({ to: "/me/clubs/new" });
  },
  head: () => ({
    meta: [
      { title: "Добавить клуб — Я ищу тренера на trenio.by" },
      {
        name: "description",
        content: "Страница клуба или секции: адрес, направления и контакт для записи.",
      },
      NOINDEX_FOLLOW,
    ],
  }),
  component: JoinClubPage,
});

const CONTACT_OPTIONS = [
  { value: "phone", label: "Телефон" },
  { value: "telegram", label: "Telegram" },
  { value: "instagram", label: "Instagram" },
  { value: "website", label: "Сайт" },
  { value: "email", label: "E-mail" },
] as const;

function JoinClubPage() {
  const create = useAuthServerFn(createClubDraftFn);
  const router = useRouter();
  const { error, pending, run, setError, redirectTo } = useAuthSubmit();
  const [name, setName] = useState("");
  const [nick, setNick] = useState("");
  const [nickTouched, setNickTouched] = useState(false);
  const [nickNote, setNickNote] = useState("");
  const [type, setType] = useState("club");
  const [brandName, setBrandName] = useState("");
  const [city, setCity] = useState("");
  const [places, setPlaces] = useState<TrainerPlace[]>([]);
  const [sportSlugs, setSportSlugs] = useState<string[]>([]);
  const [contactKind, setContactKind] =
    useState<(typeof CONTACT_OPTIONS)[number]["value"]>("phone");
  const [contactValue, setContactValue] = useState(BY_PHONE_COUNTRY_PREFIX);
  const [price, setPrice] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const localNickIssue = nick.trim() ? clubNickIssue(nick) : nickTouched ? "Укажите ник." : null;
  const nickIssue =
    localNickIssue || (nickNote && nickNote !== "Ник свободен." ? nickNote : "");
  const nickFree = !nickIssue && nickNote === "Ник свободен.";

  function changeKind(kind: typeof contactKind) {
    setContactKind(kind);
    setContactValue(kind === "phone" ? BY_PHONE_COUNTRY_PREFIX : "");
  }

  useEffect(() => {
    const address = places.find((place) => place.address.trim())?.address ?? "";
    const base = name.trim().length >= 2 ? clubNick(name) : "";
    if (!nickTouched && base) {
      void checkClubNickFn({ data: { nick: base, name, city, address } })
        .then((result) => setNick(result.free ? base : result.suggested || clubNickFromPlace(name, city, address)))
        .catch(() => setNick(base));
    }
    const next = nickTouched ? nick : nick || base;
    if (!next) {
      setNickNote("");
      return;
    }
    setNickNote("");
    const timer = window.setTimeout(() => {
      void checkClubNickFn({ data: { nick: next } })
        .then((result) => setNickNote(result.message))
        .catch(() => setNickNote(""));
    }, 280);
    return () => window.clearTimeout(timer);
  }, [city, name, nick, nickTouched, places]);

  return (
    <div className="auth-page join-account">
      <AuthStyles />
      <CabinetStyles />
      <SiteHeader />
      <main className="auth-main">
        <div className="auth-card auth-card--wide">
          <nav className="join-account__crumbs" aria-label="Хлебные крошки">
            <Link to="/">Главная</Link>
            <span aria-hidden="true">/</span>
            <Link
              to="/clubs"
              search={{ sport: "", location: "", audience: "adult", format: "all" }}
            >
              Клубы
            </Link>
            <span aria-hidden="true">/</span>
            <span className="is-current" aria-current="page">
              Добавить клуб
            </span>
          </nav>
          <div className="auth-card__head">
            <h1 className="auth-title">Добавить клуб или секцию</h1>
            <p className="auth-sub">
              Сначала только нужное для страницы. Описание, фото и остальные детали можно добавить
              после создания.
            </p>
          </div>
          <form
            className="auth-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim().length < 2) return setError("Укажите название клуба.");
              if (name.trim().length > CLUB_NAME_MAX) {
                return setError("Название клуба — не длиннее 80 символов.");
              }
              if (nickIssue) return setError(nickIssue);
              if (!city.trim()) return setError("Выберите город.");
              if (!places.some((item) => item.address.trim())) return setError("Укажите адрес клуба.");
              if (sportSlugs.length === 0) return setError("Выберите хотя бы одно направление.");
              if (
                contactValue.trim().length < 3 ||
                (contactKind === "phone" && contactValue === BY_PHONE_COUNTRY_PREFIX)
              )
                return setError("Добавьте контакт для записи.");
              setError(null);
              void run(
                () =>
                  create({
                    data: {
                      name,
                      nick,
                      type: type as
                        "club" | "studio" | "section" | "gym" | "school" | "pool" | "shared_space",
                      brandName,
                      about: "",
                      city,
                      onlineOnly: false,
                      places,
                      sportSlugs,
                      audiences: [],
                      formats: [],
                      amenities: [],
                      hours: "",
                      priceFrom: price.trim() ? Number(price) : null,
                      priceLabel: "разовое занятие",
                      phones: contactKind === "phone" ? [contactValue] : [],
                      website: contactKind === "website" ? contactValue : "",
                      telegram: contactKind === "telegram" ? contactValue : "",
                      instagram: contactKind === "instagram" ? contactValue : "",
                      email: contactKind === "email" ? contactValue : "",
                    },
                  }),
                async (result) => {
                  if (result && "slug" in result) {
                    setDone(result.slug);
                    await router.invalidate();
                    redirectTo(`/me/clubs/${result.slug}`);
                  }
                },
              );
            }}
          >
            <AuthAlert message={error} />
            <div className="join-names">
              <label className="auth-field">
                <span className="auth-field__label">
                  Название клуба
                  <small>
                    {name.length} из {CLUB_NAME_MAX}
                  </small>
                </span>
                <input
                  required
                  maxLength={CLUB_NAME_MAX}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Например, «Сила»"
                />
              </label>
              <label className="auth-field">
                <span className="auth-field__label">Тип</span>
                <select value={type} onChange={(event) => setType(event.target.value)}>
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
              <span className="auth-field__label">
                Ник
                <small>
                  {nick.length} из {CLUB_NICK_MAX}
                </small>
              </span>
              <input
                required
                type="text"
                maxLength={CLUB_NICK_MAX}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={nick}
                className={nickFree ? "is-free" : undefined}
                aria-invalid={nickIssue ? true : undefined}
                aria-describedby={nickIssue || nickFree ? "join-club-nick-check" : undefined}
                onChange={(event) => {
                  setNickTouched(true);
                  setNick(event.target.value.toLowerCase());
                }}
              />
              {nickIssue ? (
                <span className="auth-field__error" id="join-club-nick-check">
                  {nickIssue}
                </span>
              ) : nickFree ? (
                <span className="auth-field__ok" id="join-club-nick-check">
                  Ник свободен.
                </span>
              ) : null}
            </label>
            <label className="auth-field">
              <span className="auth-field__label">
                Бренд или сеть <small>необязательно</small>
              </span>
              <input
                maxLength={160}
                value={brandName}
                onChange={(event) => setBrandName(event.target.value)}
                placeholder="Если клуб входит в сеть"
              />
            </label>
            <div className="cabinet-section">
              <TrainerPlacesField
                city={city}
                places={places}
                maxPlaces={1}
                cityRequired
                onChange={(next) => {
                  if (next.city !== undefined) setCity(next.city);
                  if (next.places !== undefined) setPlaces(next.places);
                }}
              />
            </div>
            <div className="cabinet-section">
              <span className="auth-field__label">Направления</span>
              <SportEntityInput value={sportSlugs} max={MAX_CLUB_SPORTS} onChange={setSportSlugs} />
            </div>
            <div className="join-names">
              <label className="auth-field">
                <span className="auth-field__label">Способ записи</span>
                <select
                  value={contactKind}
                  onChange={(event) => changeKind(event.target.value as typeof contactKind)}
                >
                  {CONTACT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="auth-field">
                <span className="auth-field__label">Контакт</span>
                {contactKind === "phone" ? (
                  <BelarusPhoneInput
                    value={contactValue}
                    onValue={setContactValue}
                    constrain={constrainClubPhoneInput}
                  />
                ) : (
                  <input
                    required
                    value={contactValue}
                    onChange={(event) => setContactValue(event.target.value)}
                    placeholder={
                      contactKind === "telegram"
                        ? "@club или t.me/club"
                        : contactKind === "email"
                          ? "club@example.com"
                          : "https://…"
                    }
                  />
                )}
              </label>
            </div>
            <label className="auth-field">
              <span className="auth-field__label">
                Цена от, BYN <small>необязательно</small>
              </span>
              <input
                type="number"
                min="1"
                max="1000000"
                inputMode="numeric"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                placeholder="Например, 25"
              />
            </label>
            <button type="submit" className="auth-submit" disabled={pending}>
              {pending ? "Создаём…" : "Создать черновик клуба"}
            </button>
          </form>
        </div>
      </main>
      {done ? (
        <CabinetNotice
          title="Черновик клуба создан"
          message="Проверьте страницу, дополните её и выберите, когда опубликовать."
          onClose={() => setDone(null)}
        />
      ) : null}
      <SiteFooter />
    </div>
  );
}
