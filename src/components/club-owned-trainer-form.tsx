import { useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { ReviewEditor } from "@/components/review-editor";
import { SportEntityInput } from "@/components/sport-entity-input";
import { TrainerMediaField } from "@/components/trainer-media-field";
import { TrainerPlacesField } from "@/components/trainer-address-field";
import { authErrorMessage } from "@/lib/auth/errors";
import {
  addAdminTrainerPhotoFn,
  removeAdminTrainerPhotoFn,
  reorderAdminTrainerPhotosFn,
} from "@/lib/admin/trainers";
import {
  createClubTrainerFn,
  saveClubTrainerFn,
  setClubTrainerStatusFn,
  type ClubTrainerDraft,
} from "@/lib/clubs/owned-trainers";
import type { TrainerPlace } from "@/lib/geo/schemas";

const STATUS_LABEL = {
  draft: "Не опубликована",
  published: "Опубликована",
  hidden: "Скрыта",
  archived: "Снята с публикации",
} as const;

export function ClubOwnedTrainerForm({
  clubs,
  draft,
  home = "me",
}: {
  clubs: Array<{ slug: string; name: string }>;
  draft?: ClubTrainerDraft;
  home?: "me" | "admin";
}) {
  const router = useRouter();
  const clubSlug = draft?.clubSlug || clubs[0]?.slug || "";
  const [firstName, setFirstName] = useState(draft?.firstName ?? "");
  const [lastName, setLastName] = useState(draft?.lastName ?? "");
  const [headline, setHeadline] = useState(draft?.headline ?? "");
  const [bio, setBio] = useState(draft?.bio ?? "");
  const [sportSlugs, setSportSlugs] = useState(draft?.sportSlugs ?? []);
  const [city, setCity] = useState(draft?.city ?? "");
  const [places, setPlaces] = useState<TrainerPlace[]>(draft?.places ?? []);
  const [instagram, setInstagram] = useState(draft?.instagram ?? "");
  const [telegram, setTelegram] = useState(draft?.telegram ?? "");
  const [price, setPrice] = useState(draft?.priceFrom?.toString() ?? "");
  const [experience, setExperience] = useState(draft?.experienceYears ? String(draft.experienceYears) : "");
  const [formats, setFormats] = useState(draft?.formats ?? []);
  const [audiences, setAudiences] = useState(draft?.audiences ?? []);
  const [status, setStatus] = useState(draft?.status ?? "draft");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function payload() {
    return {
      firstName,
      lastName,
      headline,
      bio,
      sportSlugs,
      city,
      places,
      instagram,
      telegram,
      priceFrom: price.trim() ? Number(price) : null,
      experienceYears: experience.trim() ? Number(experience) : 0,
      formats,
      audiences,
    };
  }

  function toggle<T extends string>(list: T[], value: T, setList: (next: T[]) => void) {
    setList(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  }

  return (
    <form
      className="cabinet-form club-owned-trainer"
      onSubmit={(event) => {
        event.preventDefault();
        setPending(true);
        setError(null);
        const save = draft
          ? saveClubTrainerFn({ data: { ...payload(), slug: draft.slug } })
          : createClubTrainerFn({ data: clubSlug ? { ...payload(), clubSlug } : payload() });
        void save
          .then(async (result) => {
            if (!draft && result && "slug" in result && typeof result.slug === "string") {
              const nextClub =
                "clubSlug" in result && typeof result.clubSlug === "string" && result.clubSlug
                  ? result.clubSlug
                  : clubSlug;
              if (nextClub) {
                await router.navigate({
                  to:
                    home === "admin"
                      ? "/admin/clubs/$slug/trainers/$trainerSlug"
                      : "/me/clubs/$slug/trainers/$trainerSlug",
                  params: { slug: nextClub, trainerSlug: result.slug },
                });
                return;
              }
              await router.navigate({ to: "/me/trainers/$slug", params: { slug: result.slug } });
              return;
            }
            setNotice("Карточка сохранена.");
            await router.invalidate();
          })
          .catch((err: unknown) => setError(authErrorMessage(err)))
          .finally(() => setPending(false));
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: FORM_CSS }} />
      {draft ? (
        <p className="cabinet-note">
          {draft.clubName} · {STATUS_LABEL[status]}. Страница тренера ведётся клубом, вход клуба не меняется.
        </p>
      ) : null}
      <div className="cabinet-form__row">
        <label>
          <span>Имя</span>
          <input required value={firstName} onChange={(event) => setFirstName(event.target.value)} />
        </label>
        <label>
          <span>Фамилия</span>
          <input value={lastName} onChange={(event) => setLastName(event.target.value)} />
        </label>
      </div>
      <label>
        <span>Заголовок</span>
        <input required value={headline} onChange={(event) => setHeadline(event.target.value)} />
      </label>
      <div>
        <span className="cabinet-media__label">Как представить</span>
        <ReviewEditor value={bio} onChange={setBio} placeholder="Чему учит и как проходят занятия" />
      </div>
      <div>
        <span className="cabinet-media__label">Направления</span>
        <SportEntityInput value={sportSlugs} onChange={setSportSlugs} />
      </div>
      <TrainerPlacesField
        city={city}
        places={places}
        cityRequired
        onChange={(next) => {
          if (next.city !== undefined) setCity(next.city);
          if (next.places !== undefined) setPlaces(next.places);
        }}
      />
      <div className="cabinet-form__row">
        <label>
          <span>Instagram</span>
          <input value={instagram} onChange={(event) => setInstagram(event.target.value)} placeholder="https://www.instagram.com/…" />
        </label>
        <label>
          <span>Telegram</span>
          <input value={telegram} onChange={(event) => setTelegram(event.target.value)} placeholder="@name" />
        </label>
      </div>
      <div className="cabinet-form__row">
        <label>
          <span>Разовое занятие, BYN</span>
          <input type="number" min="1" value={price} onChange={(event) => setPrice(event.target.value)} />
        </label>
        <label>
          <span>Стаж, лет</span>
          <input type="number" min="0" value={experience} onChange={(event) => setExperience(event.target.value)} />
        </label>
      </div>
      <div className="cabinet-choices" role="group" aria-label="Формат">
        {(
          [
            ["individual", "Индивидуально"],
            ["group", "Группа"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={formats.includes(value) ? "is-on" : undefined}
            aria-pressed={formats.includes(value)}
            onClick={() => toggle(formats, value, setFormats)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="cabinet-choices" role="group" aria-label="Для кого">
        {(
          [
            ["adult", "Взрослые"],
            ["teen", "Подростки"],
            ["kid", "Дети"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={audiences.includes(value) ? "is-on" : undefined}
            aria-pressed={audiences.includes(value)}
            onClick={() => toggle(audiences, value, setAudiences)}
          >
            {label}
          </button>
        ))}
      </div>
      {draft ? (
        <TrainerMediaField
          initial={draft.photos}
          max={9}
          addLabel="Добавить фото"
          doneLabel="Готово"
          onUpload={async (image) => {
            const result = await addAdminTrainerPhotoFn({ data: { slug: draft.slug, image } });
            return result.photo;
          }}
          onRemove={async (path) => {
            await removeAdminTrainerPhotoFn({ data: { slug: draft.slug, path } });
          }}
          onReorder={async (paths) => {
            await reorderAdminTrainerPhotosFn({ data: { slug: draft.slug, paths } });
          }}
        />
      ) : null}
      {error ? <p className="cabinet-note">{error}</p> : null}
      {notice ? <p className="cabinet-note">{notice}</p> : null}
      {draft && !draft.canPublish ? (
        <p className="cabinet-note">Сначала подтвердите почту или телефон клуба.</p>
      ) : null}
      <div className="cabinet-form__actions">
        <button className="cabinet-form__submit" type="submit" disabled={pending}>
          {pending ? "Сохраняем…" : draft ? "Сохранить карточку" : "Создать тренера"}
        </button>
        {draft
          ? (["published", "hidden", "archived", "draft"] as const)
              .filter((item) => item !== status)
              .map((item) => (
                <button
                  key={item}
                  type="button"
                  className="cabinet-form__ghost"
                  disabled={pending || (item === "published" && !draft.canPublish)}
                  onClick={() => {
                    setPending(true);
                    setError(null);
                    void setClubTrainerStatusFn({ data: { slug: draft.slug, status: item } })
                      .then(async () => {
                        setStatus(item);
                        setNotice(STATUS_LABEL[item]);
                        await router.invalidate();
                      })
                      .catch((err: unknown) => setError(authErrorMessage(err)))
                      .finally(() => setPending(false));
                  }}
                >
                  {item === "published"
                    ? "Опубликовать"
                    : item === "hidden"
                      ? "Скрыть"
                      : item === "archived"
                        ? "Снять с публикации"
                        : "Вернуть в черновик"}
                </button>
              ))
          : null}
      </div>
    </form>
  );
}

const FORM_CSS = `
.club-owned-trainer button { transition: transform 0.18s ease, background 0.18s ease, box-shadow 0.18s ease; }
.club-owned-trainer button:hover:not(:disabled) { transform: translateY(-1px); }
.club-owned-trainer button:active:not(:disabled) { transform: translateY(0) scale(0.98); }
@media (prefers-reduced-motion: reduce) {
  .club-owned-trainer button { transition: none; }
  .club-owned-trainer button:hover, .club-owned-trainer button:active { transform: none; }
}
`;
