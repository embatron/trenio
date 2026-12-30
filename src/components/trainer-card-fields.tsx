import { useEffect, useState, type ReactNode } from "react";

import { BelarusPhoneInput } from "@/components/belarus-phone-input";
import { PhoneCodeDialogs, usePhoneCodeDialog } from "@/components/phone-code-dialog";
import { InstagramIcon, TelegramIcon, ThreadsIcon } from "@/components/brand-icons";
import { ReviewEditor } from "@/components/review-editor";
import { TrainerPlacesField } from "@/components/trainer-address-field";
import { SportEntityInput } from "@/components/sport-entity-input";
import { TrainerCertificatesField } from "@/components/trainer-certificates-field";
import { TrainerMediaField } from "@/components/trainer-media-field";
import { MAX_TRAINER_PHOTOS } from "@/lib/admin/trainers";
import type { TrainerCertificate } from "@/lib/catalog/certificate-file";
import { authErrorMessage } from "@/lib/auth/errors";
import { visibleAccountEmail } from "@/lib/auth/pending-email";
import { reviewPlainText } from "@/lib/catalog/review-html";
import { ContactStatusMark } from "@/components/trainer-contact-status";
import { BY_PHONE_COUNTRY_PREFIX, constrainBelarusPhoneInput } from "@/lib/auth/phone";
import type { TrainerPlace } from "@/lib/geo/schemas";
import {
  TRAINER_AUDIENCE_OPTIONS,
  TRAINER_FORMAT_OPTIONS,
  type TrainerAudience,
  type TrainerFormat,
} from "@/lib/catalog/published-trainers";

export type TrainerCardValues = {
  firstName: string;
  lastName: string;
  headline: string;
  bio: string;
  about: string;
  sportSlugs: string[];
  city: string;
  district: string;
  places: TrainerPlace[];
  priceFrom: number | null;
  experienceYears: number;
  instagram: string;
  telegram: string;
  threads: string;
  email: string;
  formats: TrainerFormat[];
  audiences: TrainerAudience[];
};

type PhoneCodeResult = { message: string; already?: boolean; devCode?: string };

export type TrainerEmailControl = {
  verified: boolean;
  onRequest: (email: string) => Promise<PhoneCodeResult>;
  onConfirm: (email: string, code: string) => Promise<{ message: string }>;
  onVerified: () => void;
};

export type TrainerPhoneControl =
  | { linked: false; value: string; onChange: (value: string) => void; locked?: boolean }
  | {
      linked: true;
      value: string;
      verified: boolean;
      onRequest: (phone: string) => Promise<PhoneCodeResult>;
      onConfirm: (phone: string, code: string) => Promise<{ message: string }>;
      onVerified: () => void;
    };

type MediaHandlers = {
  initial: string[];
  onUpload: (image: string) => Promise<string>;
  onRemove: (path: string) => Promise<void>;
  onReorder?: (paths: string[]) => Promise<void>;
};

type CertificateHandlers = {
  initial: TrainerCertificate[];
  onUpload: (
    file: { name: string; dataUrl: string },
    caption: string,
  ) => Promise<TrainerCertificate>;
  onCaption: (path: string, caption: string) => Promise<void>;
  onRemove: (path: string) => Promise<void>;
};

export const TRAINER_PROFILE_SECTIONS = [
  { id: "trainer-photos", label: "Фото" },
  { id: "trainer-main", label: "Основное" },
  { id: "trainer-docs", label: "Документы" },
  { id: "trainer-work", label: "Тренировки" },
  { id: "trainer-places", label: "Адреса" },
  { id: "trainer-contacts", label: "Контакты" },
] as const;

export function trainerCardSteps(options?: {
  contacts?: boolean;
  places?: boolean;
  work?: boolean;
  photosRequired?: boolean;
  placesRequired?: boolean;
}) {
  const contacts = options?.contacts ?? true;
  const places = options?.places ?? true;
  const work = options?.work ?? true;
  const photosRequired = options?.photosRequired ?? true;
  const placesRequired = options?.placesRequired ?? true;
  return TRAINER_PROFILE_SECTIONS.filter((section) => {
    if (section.id === "trainer-contacts") return contacts;
    if (section.id === "trainer-places") return places;
    if (section.id === "trainer-work") return work;
    return true;
  }).map((section) => {
    if (section.id === "trainer-photos") return { ...section, required: photosRequired };
    if (section.id === "trainer-main") return { ...section, required: true };
    if (section.id === "trainer-docs") return { ...section, skippable: true };
    if (section.id === "trainer-work") return { ...section, required: true };
    if (section.id === "trainer-places") return { ...section, required: placesRequired };
    return { ...section };
  });
}

function trainerPhoneFilled(phone: string | undefined) {
  const value = phone?.trim() ?? "";
  return Boolean(value && value !== BY_PHONE_COUNTRY_PREFIX);
}

/** A step is green only while that step still has content. */
export function trainerFilledSteps(input: {
  photos: number;
  certificates: number;
  values: Pick<
    TrainerCardValues,
    | "firstName"
    | "lastName"
    | "headline"
    | "bio"
    | "about"
    | "sportSlugs"
    | "city"
    | "places"
    | "priceFrom"
    | "experienceYears"
    | "instagram"
    | "telegram"
    | "threads"
    | "email"
    | "formats"
    | "audiences"
  >;
  phone?: string;
  accountFilled?: boolean;
  publishFilled?: boolean;
}) {
  const filled: string[] = [];
  if (input.accountFilled) filled.push("join-account");
  if (input.photos > 0) filled.push("trainer-photos");
  if (
    input.values.firstName.trim() ||
    input.values.lastName.trim() ||
    input.values.headline.trim() ||
    reviewPlainText(input.values.bio) ||
    input.values.sportSlugs.length > 0
  ) {
    filled.push("trainer-main");
  }
  if (input.certificates > 0) filled.push("trainer-docs");
  if (
    reviewPlainText(input.values.about) ||
    (input.values.priceFrom != null && input.values.priceFrom >= 1) ||
    input.values.experienceYears >= 1 ||
    input.values.formats.length > 0 ||
    input.values.audiences.length > 0
  ) {
    filled.push("trainer-work");
  }
  if (input.values.city.trim() || input.values.places.some((place) => place.address.trim())) {
    filled.push("trainer-places");
  }
  if (
    trainerPhoneFilled(input.phone) ||
    input.values.instagram.trim() ||
    input.values.telegram.trim() ||
    input.values.threads.trim() ||
    input.values.email.trim()
  ) {
    filled.push("trainer-contacts");
  }
  if (input.publishFilled) filled.push("trainer-publish");
  return filled;
}

function ProfileSection({
  id,
  title,
  tone,
  plain,
  required = false,
  hidden = false,
  children,
}: {
  id: (typeof TRAINER_PROFILE_SECTIONS)[number]["id"];
  title: string;
  tone?: "place";
  plain?: boolean;
  required?: boolean;
  hidden?: boolean;
  children: ReactNode;
}) {
  if (plain) return hidden ? null : <>{children}</>;
  return (
    <section
      id={id}
      className={tone ? `cabinet-section cabinet-section--${tone}` : "cabinet-section"}
      aria-labelledby={`${id}-title`}
      hidden={hidden}
    >
      <h3 id={`${id}-title`} className={required ? "is-required" : undefined}>{title}</h3>
      {children}
    </section>
  );
}

function HideContact({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (hidden: boolean) => void;
}) {
  return (
    <label className="cabinet-contact__hide">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>Не показывать на странице</span>
    </label>
  );
}

function optionalYears(raw: string, max: number) {
  if (!raw.trim()) return 0;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) return 0;
  return Math.min(value, max);
}

function optionalPrice(raw: string): number | null {
  if (!raw.trim()) return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) return null;
  return Math.min(value, 1_000_000);
}

function toggleValue<T extends string>(list: T[], value: T) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function LineMark({ children }: { children: ReactNode }) {
  return (
    <svg className="line-icon" viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

function PhoneMark() {
  return (
    <LineMark>
      <path d="M8 4h3l1.5 3.5-2 1.2a11 11 0 0 0 4.8 4.8l1.2-2L20 13v3a2 2 0 0 1-2 2A14 14 0 0 1 6 6a2 2 0 0 1 2-2z" />
    </LineMark>
  );
}

function MailMark() {
  return (
    <LineMark>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 7l9 6 9-6" />
    </LineMark>
  );
}

function ContactControl({ locked, children }: { locked?: boolean; children: ReactNode }) {
  return <div className={locked ? "cabinet-brand-field is-locked" : "cabinet-brand-field"}>{children}</div>;
}

function EmailField({
  email,
  verified,
  onRequest,
  onConfirm,
  onVerified,
}: TrainerEmailControl & { email: string }) {
  const [editing, setEditing] = useState(!email);
  const [value, setValue] = useState(email);
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (editing) return;
    setValue(email);
  }, [editing, email]);

  return (
    <div>
      <label>
        <span className="cabinet-form__label-row">
          <span>Почта</span>
          <span className="cabinet-form__label-end">
            <ContactStatusMark added={Boolean(email)} verified={email ? verified : null} gender="f" />
          {email && !editing ? (
            <button type="button" className="cabinet-edit" onClick={() => setEditing(true)}>
              Редактировать
            </button>
          ) : email ? (
            <button
              type="button"
              className="cabinet-edit"
              onClick={() => {
                setValue(email);
                setEditing(false);
                setSent(false);
                setCode("");
                setStatus("");
              }}
            >
              Отмена
            </button>
          ) : null}
          </span>
        </span>
        <ContactControl locked={Boolean(email) && !editing}>
          <MailMark />
          <input
            type="email"
            inputMode="email"
            autoComplete="off"
            readOnly={Boolean(email) && !editing}
            maxLength={320}
            placeholder="name@example.com"
            value={editing || !email ? value : email}
            onChange={(event) => {
              setValue(event.target.value);
              setSent(false);
            }}
          />
        </ContactControl>
      </label>
      {editing ? (
        <div className="cabinet-form__actions">
          <button
            className="cabinet-form__cta"
            type="button"
            disabled={pending}
            onClick={() => {
              setPending(true);
              setStatus("");
              void onRequest(value)
                .then((result) => {
                  setStatus(
                    result.devCode ? `${result.message} Код: ${result.devCode}` : result.message,
                  );
                  setSent(!result.already);
                  if (result.already) {
                    setEditing(false);
                    onVerified();
                  }
                })
                .catch((err: unknown) => setStatus(authErrorMessage(err)))
                .finally(() => setPending(false));
            }}
          >
            Подтвердить
          </button>
        </div>
      ) : null}
      {editing && sent ? (
        <label>
          <span className="is-required">Код из письма</span>
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
          <div className="cabinet-form__actions">
            <button
              className="cabinet-form__cta"
              type="button"
              disabled={pending}
              onClick={() => {
                setPending(true);
                void onConfirm(value, code)
                  .then((result) => {
                    setStatus(result.message);
                    setSent(false);
                    setCode("");
                    setEditing(false);
                    onVerified();
                  })
                  .catch((err: unknown) => setStatus(authErrorMessage(err)))
                  .finally(() => setPending(false));
              }}
            >
              Подтвердить код
            </button>
          </div>
        </label>
      ) : null}
      {status ? (
        <p className="cabinet-note" role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}

function PhoneField({ phone, self, signup = false }: { phone: TrainerPhoneControl; self: boolean; signup?: boolean }) {
  const [editing, setEditing] = useState(phone.linked ? !phone.value : false);
  const [phoneCaret, setPhoneCaret] = useState(0);
  const [value, setValue] = useState(
    phone.linked ? constrainBelarusPhoneInput(phone.value || BY_PHONE_COUNTRY_PREFIX) : phone.value,
  );
  useEffect(() => {
    if (!phone.linked || editing) return;
    setValue(constrainBelarusPhoneInput(phone.value));
  }, [editing, phone]);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const codeDialog = usePhoneCodeDialog(() => {
    setEditing(false);
    if (phone.linked) phone.onVerified();
  });

  if (!phone.linked) {
    return (
      <label>
        <span>Телефон</span>
        <ContactControl locked={phone.locked}>
          <PhoneMark />
          <BelarusPhoneInput
            value={phone.value || BY_PHONE_COUNTRY_PREFIX}
            readOnly={phone.locked}
            onValue={(next) => phone.onChange(next === BY_PHONE_COUNTRY_PREFIX ? "" : next)}
          />
        </ContactControl>
      </label>
    );
  }

  const verified = phone.verified && !editing;

  return (
    <div>
      <label>
        <span className="cabinet-form__label-row">
          <span>Телефон</span>
          <span className="cabinet-form__label-end">
            <ContactStatusMark
              added={Boolean(phone.value)}
              verified={phone.value ? phone.verified : null}
              gender="m"
            />
          {phone.value && !editing ? (
            <button
              type="button"
              className="cabinet-edit"
              onClick={() => {
                setValue(constrainBelarusPhoneInput(phone.value || BY_PHONE_COUNTRY_PREFIX));
                setEditing(true);
                setPhoneCaret((tick) => tick + 1);
              }}
            >
              Редактировать
            </button>
          ) : phone.value ? (
            <button
              type="button"
              className="cabinet-edit"
              onClick={() => {
                setValue(constrainBelarusPhoneInput(phone.value));
                setEditing(false);
                setStatus("");
              }}
            >
              Отмена
            </button>
          ) : null}
          </span>
        </span>
        <ContactControl locked={!editing}>
          <PhoneMark />
          <BelarusPhoneInput
            readOnly={!editing}
            focusCaret={editing ? phoneCaret : 0}
            value={
              editing ? value : constrainBelarusPhoneInput(phone.value || BY_PHONE_COUNTRY_PREFIX)
            }
            onValue={(next) => {
              setValue(next);
              codeDialog.reset();
            }}
          />
        </ContactControl>
      </label>
      <p className="cabinet-note">
        {verified
          ? "Номер виден на публичной странице."
          : self
            ? "На публичной странице номер виден только после SMS."
            : "Номер совпадает с телефоном аккаунта и виден на сайте только после SMS."}
      </p>
      {editing ? (
        <div className="cabinet-form__actions">
          <button
            className="cabinet-form__cta"
            type="button"
            disabled={pending}
            onClick={() => {
              setPending(true);
              setStatus("");
              void phone
                .onRequest(value || BY_PHONE_COUNTRY_PREFIX)
                .then((result) => {
                  setStatus("");
                  codeDialog.openFromRequest(result);
                })
                .catch((err: unknown) => setStatus(authErrorMessage(err)))
                .finally(() => setPending(false));
            }}
          >
            Подтвердить
          </button>
        </div>
      ) : null}
      {editing && codeDialog.issued && codeDialog.phase === "closed" ? (
        <div className="cabinet-form__actions">
          <button className="cabinet-form__cta" type="button" onClick={codeDialog.reopen}>Ввести код</button>
        </div>
      ) : null}
      <PhoneCodeDialogs
        phase={codeDialog.phase}
        code={codeDialog.code}
        error={codeDialog.error}
        pending={codeDialog.pending}
        devCode={codeDialog.devCode}
        doneMessage={codeDialog.doneMessage}
        onCode={codeDialog.setCode}
        onSubmit={() => {
          void codeDialog.submit(() => phone.onConfirm(value, codeDialog.code));
        }}
        onCloseCode={codeDialog.closeCode}
        onCloseDone={codeDialog.closeDone}
      />
      {status ? (
        <p className="cabinet-note" role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}

export function TrainerCardFields({
  values,
  onChange,
  photos,
  certificates,
  phone,
  emailConfirm,
  leading,
  nick,
  nickFirst = false,
  onNickSupport,
  afterAddress,
  priceLabel = "Цена от, BYN",
  self = false,
  bioInvalid = false,
  telegramVerified = false,
  signup = false,
  mode = "full",
  textOnly = false,
  hidePlaces = false,
  clubCreating = false,
  section,
  contactHide,
}: {
  values: TrainerCardValues;
  onChange: (values: TrainerCardValues) => void;
  photos: MediaHandlers | null;
  certificates: CertificateHandlers | null;
  phone: TrainerPhoneControl;
  emailConfirm?: TrainerEmailControl;
  leading?: ReactNode;
  nick?: string;
  nickFirst?: boolean;
  onNickSupport?: () => void;
  afterAddress?: ReactNode;
  priceLabel?: string;
  self?: boolean;
  bioInvalid?: boolean;
  telegramVerified?: boolean;
  /** Public signup. Same card fields, without a nick and without a second mailbox. */
  signup?: boolean;
  mode?: "full" | "profile" | "contacts";
  /** Project lead. The public page is a text description, without a sport or a price. */
  textOnly?: boolean;
  /** Club-created card. The address comes from the assigned halls. */
  hidePlaces?: boolean;
  /** Club create. A photo is required before the next step. */
  clubCreating?: boolean;
  /** Show one card block. Other blocks stay mounted and hidden. */
  section?: (typeof TRAINER_PROFILE_SECTIONS)[number]["id"];
  /** Club-created contacts. Same «Не показывать на странице» as a regular trainer. */
  contactHide?: {
    phone: boolean;
    instagram: boolean;
    telegram: boolean;
    threads: boolean;
    onChange: (channel: "phone" | "instagram" | "telegram" | "threads", hidden: boolean) => void;
  };
}) {
  function patch(partial: Partial<TrainerCardValues>) {
    onChange({ ...values, ...partial });
  }
  const showProfile = mode !== "contacts";
  const showContacts = mode !== "profile" && (!self || signup);
  const hideSection = (id: (typeof TRAINER_PROFILE_SECTIONS)[number]["id"]) =>
    Boolean(section) && section !== id;
  const own = self || signup;
  const nickBlock = nick ? (
    <div>
      <label>
        <span>Ник</span>
        <input
          className="is-locked"
          value={nick}
          readOnly
          required
          aria-readonly="true"
          autoComplete="username"
        />
      </label>
      {onNickSupport ? (
        <button type="button" className="cabinet-text-link" onClick={onNickSupport}>
          Сменить ник
        </button>
      ) : null}
    </div>
  ) : null;

  return (
    <>
      {nickFirst ? nickBlock : null}
      {showProfile ? (
      <>
      <ProfileSection id="trainer-photos" title="Фото" required={signup || clubCreating || self} hidden={hideSection("trainer-photos")}>
        {photos ? (
          <TrainerMediaField
            initial={photos.initial}
            max={MAX_TRAINER_PHOTOS}
            addLabel="Загрузить фото"
            doneLabel="Фото загружено"
            onUpload={photos.onUpload}
            onRemove={photos.onRemove}
            onReorder={photos.onReorder}
            counter
          />
        ) : (
          <p className="cabinet-note">Фото пока недоступны.</p>
        )}
      </ProfileSection>
      <ProfileSection id="trainer-main" title="Основное" hidden={hideSection("trainer-main")}>
        {leading}
        {nickFirst ? null : nickBlock}
        {self && !signup ? null : signup ? (
          <label id="trainer-name">
            <span>Заголовок страницы</span>
            <input
              value={values.headline}
              maxLength={200}
              placeholder="Фитнес-тренер"
              onChange={(event) => patch({ headline: event.target.value })}
            />
          </label>
        ) : (
          <>
            <label id="trainer-name">
              <span>Заголовок страницы</span>
              <input
                required={hidePlaces}
                value={values.headline}
                maxLength={200}
                placeholder="Фитнес-тренер"
                onChange={(event) => patch({ headline: event.target.value })}
              />
            </label>
            <div className="cabinet-form__row">
              <label>
                <span>Имя</span>
                <input
                  required
                  value={values.firstName}
                  maxLength={100}
                  autoComplete="given-name"
                  onChange={(event) => patch({ firstName: event.target.value })}
                />
              </label>
              <label>
                <span>Фамилия, необязательно</span>
                <input
                  value={values.lastName}
                  maxLength={100}
                  autoComplete="family-name"
                  onChange={(event) => patch({ lastName: event.target.value })}
                />
              </label>
            </div>
          </>
        )}
        {own ? (
          <div>
            <span className={signup || self ? "cabinet-media__label is-required" : "cabinet-media__label"}>Как меня представить</span>
            <ReviewEditor
              value={values.bio}
              onChange={(bio) => patch({ bio })}
              placeholder="Коротко о себе"
              invalid={bioInvalid}
            />
          </div>
        ) : (
          <div>
            <span className={hidePlaces ? "cabinet-media__label is-required" : "cabinet-media__label"}>Обо мне</span>
            <ReviewEditor
              value={values.bio}
              onChange={(bio) => patch({ bio })}
              placeholder="Коротко о себе"
            />
          </div>
        )}
        {textOnly ? null : (
          <div>
            <span className="cabinet-media__label is-required">
              {own ? "Мои виды спорта" : "Виды спорта"}
            </span>
            <SportEntityInput
              value={values.sportSlugs}
              onChange={(sportSlugs) => patch({ sportSlugs })}
            />
          </div>
        )}
      </ProfileSection>
      <ProfileSection id="trainer-docs" title="Документы (диплом, курсы и пр.)" hidden={hideSection("trainer-docs")}>
        {certificates ? (
          <TrainerCertificatesField
            initial={certificates.initial}
            onUpload={certificates.onUpload}
            onCaption={certificates.onCaption}
            onRemove={certificates.onRemove}
          />
        ) : (
          <p className="cabinet-note">Документы пока недоступны.</p>
        )}
      </ProfileSection>
      {textOnly ? null : (
      <ProfileSection id="trainer-work" title="Тренировки" hidden={hideSection("trainer-work")}>
        <div>
          <span className="cabinet-media__label">Как проходят тренировки</span>
          <ReviewEditor
            value={values.about}
            onChange={(about) => patch({ about })}
            placeholder="Как проходят тренировки"
          />
        </div>
        <div className="cabinet-form__row cabinet-form__row--pair">
          <label>
            <span>{own ? "Мой тренерский стаж, лет" : "Общий тренерский стаж, лет"}</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={80}
              step={1}
              value={values.experienceYears >= 1 ? values.experienceYears : ""}
              onChange={(event) => patch({ experienceYears: optionalYears(event.target.value, 80) })}
            />
          </label>
          <label>
            <span>{priceLabel}</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={1000000}
              step={1}
              value={values.priceFrom ?? ""}
              onChange={(event) => patch({ priceFrom: optionalPrice(event.target.value) })}
            />
          </label>
        </div>
        <div>
          <span className={signup ? "cabinet-media__label is-required" : "cabinet-media__label"}>
            {own ? "Формат моих тренировок" : "Формат занятий"}
          </span>
          <div
            className="cabinet-choices"
            role="group"
            aria-label={own ? "Формат моих тренировок" : "Формат занятий"}
          >
            {TRAINER_FORMAT_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={values.formats.includes(option.id) ? "is-on" : undefined}
                aria-pressed={values.formats.includes(option.id)}
                onClick={() => patch({ formats: toggleValue(values.formats, option.id) })}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className={signup ? "cabinet-media__label is-required" : "cabinet-media__label"}>С кем я работаю</span>
          <div className="cabinet-choices" role="group" aria-label="С кем я работаю">
            {TRAINER_AUDIENCE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={values.audiences.includes(option.id) ? "is-on" : undefined}
                aria-pressed={values.audiences.includes(option.id)}
                onClick={() => {
                  const next = toggleValue(values.audiences, option.id);
                  patch({ audiences: next });
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </ProfileSection>
      )}
      {hidePlaces ? null : (
      <ProfileSection id="trainer-places" title="Адреса" tone="place" hidden={hideSection("trainer-places")}>
        <TrainerPlacesField
          city={values.city}
          places={values.places}
          cityRequired={own && !textOnly}
          onChange={(next) => patch(next)}
        />
        {afterAddress}
      </ProfileSection>
      )}
      </>
      ) : null}
      {showContacts ? (
      <ProfileSection id="trainer-contacts" title="Контакты" plain={mode === "contacts"} hidden={hideSection("trainer-contacts")}>
        <div className="trainer-card-contacts">
          <div className="trainer-card-contact">
            <PhoneField phone={phone} self={self} signup={signup} />
            {contactHide && phone.value.trim() ? (
              <HideContact
                checked={contactHide.phone}
                onChange={(hidden) => contactHide.onChange("phone", hidden)}
              />
            ) : null}
          </div>
          <div className="trainer-card-contact">
            <label>
              <span className="cabinet-form__label-row">
                <span>Instagram</span>
                {self ? (
                  <ContactStatusMark
                    added={Boolean(values.instagram.trim())}
                    verified={values.instagram.trim() ? true : null}
                    gender="m"
                  />
                ) : null}
              </span>
              <ContactControl locked={self && !signup}>
                <InstagramIcon />
                <input
                  value={values.instagram}
                  maxLength={300}
                  placeholder="https://instagram.com/…"
                  readOnly={self && !signup}
                  aria-readonly={self && !signup ? true : undefined}
                  className={self && !signup ? "is-locked" : undefined}
                  onChange={self && !signup ? undefined : (event) => patch({ instagram: event.target.value })}
                />
              </ContactControl>
              {self ? (
                <p className="cabinet-note">Ник Instagram менять нельзя. По нему открывается кабинет.</p>
              ) : null}
            </label>
            {contactHide && values.instagram.trim() ? (
              <HideContact
                checked={contactHide.instagram}
                onChange={(hidden) => contactHide.onChange("instagram", hidden)}
              />
            ) : null}
          </div>
          <div className="trainer-card-contact">
            <label>
              <span className="cabinet-form__label-row">
                <span>Telegram</span>
                {self ? (
                  <ContactStatusMark
                    added={Boolean(values.telegram.trim())}
                    verified={values.telegram.trim() ? telegramVerified : null}
                    gender="m"
                  />
                ) : null}
              </span>
              <ContactControl>
                <TelegramIcon />
                <input
                  value={values.telegram}
                  maxLength={300}
                  placeholder="https://t.me/…"
                  onChange={(event) => patch({ telegram: event.target.value })}
                />
              </ContactControl>
              {self ? (
                <p className="cabinet-note">
                  {telegramVerified
                    ? "Имя видно на публичной странице."
                    : "На публичной странице появится после подтверждения ботом."}
                </p>
              ) : null}
            </label>
            {contactHide && values.telegram.trim() ? (
              <HideContact
                checked={contactHide.telegram}
                onChange={(hidden) => contactHide.onChange("telegram", hidden)}
              />
            ) : null}
          </div>
          {signup ? null : (
            <div className="trainer-card-contact">
              <label>
                <span>Threads</span>
                <ContactControl>
                  <span className="threads-mark">
                    <ThreadsIcon />
                  </span>
                  <input
                    value={values.threads}
                    maxLength={300}
                    placeholder="https://www.threads.com/@…"
                    onChange={(event) => patch({ threads: event.target.value })}
                  />
                </ContactControl>
              </label>
              {contactHide && values.threads.trim() ? (
                <HideContact
                  checked={contactHide.threads}
                  onChange={(hidden) => contactHide.onChange("threads", hidden)}
                />
              ) : null}
            </div>
          )}
          {signup ? null : (
            <div className="trainer-card-contact trainer-card-contact--wide">
              {emailConfirm ? (
                <EmailField email={visibleAccountEmail(values.email)} {...emailConfirm} />
              ) : (
                <label>
                  <span>Почта</span>
                  <ContactControl>
                    <MailMark />
                    <input
                      type="email"
                      inputMode="email"
                      autoComplete="off"
                      value={visibleAccountEmail(values.email)}
                      maxLength={320}
                      placeholder="name@example.com"
                      onChange={(event) => patch({ email: event.target.value })}
                    />
                  </ContactControl>
                </label>
              )}
            </div>
          )}
        </div>
        {signup ? (
          <p className="cabinet-note">
            Телефон, Instagram и Telegram сохраняются на карточке. Телефон и Telegram подтверждаются в кабинете и до этого не показываются на странице.
          </p>
        ) : null}
      </ProfileSection>
      ) : null}
    </>
  );
}
