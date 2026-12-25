import { useRouter } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";

import { CabinetStepNav, CabinetSteps, stepShift, type CabinetStep } from "@/components/cabinet-steps";
import { TrainerCardFields, type TrainerCardValues } from "@/components/trainer-card-fields";
import { authErrorMessage } from "@/lib/auth/errors";
import {
  addAdminTrainerCertificateFn,
  addAdminTrainerPhotoFn,
  removeAdminTrainerCertificateFn,
  removeAdminTrainerPhotoFn,
  reorderAdminTrainerPhotosFn,
  updateAdminTrainerCertificateFn,
} from "@/lib/admin/trainers";
import type { TrainerCertificate } from "@/lib/catalog/certificate-file";
import { effectiveAudiences } from "@/lib/catalog/published-trainers";
import {
  createClubTrainerFn,
  saveClubTrainerFn,
  type ClubTrainerDraft,
} from "@/lib/clubs/owned-trainers";

const TRAINER_STEPS = [
  { id: "trainer-photos", label: "Фото" },
  { id: "trainer-main", label: "Основное" },
  { id: "trainer-docs", label: "Документы" },
  { id: "trainer-work", label: "Тренировки" },
  { id: "trainer-contacts", label: "Контакты" },
] as const satisfies CabinetStep[];

const STATUS_LABEL = {
  draft: "Не опубликована",
  published: "Опубликована",
  hidden: "Скрыта",
  archived: "Снята с публикации",
} as const;

function valuesFrom(draft?: ClubTrainerDraft): TrainerCardValues {
  return {
    firstName: draft?.firstName ?? "",
    lastName: draft?.lastName ?? "",
    headline: draft?.headline ?? "",
    bio: draft?.bio ?? "",
    about: draft?.about ?? "",
    sportSlugs: draft?.sportSlugs ?? [],
    city: draft?.city ?? "",
    district: draft?.district ?? "",
    places: [],
    priceFrom: draft?.priceFrom != null && draft.priceFrom >= 1 ? draft.priceFrom : null,
    experienceYears: draft?.experienceYears && draft.experienceYears >= 1 ? draft.experienceYears : 0,
    instagram: draft?.instagram ?? "",
    telegram: draft?.telegram ?? "",
    threads: draft?.threads ?? "",
    email: draft?.email ?? "",
    formats: draft?.formats ?? [],
    audiences: effectiveAudiences(draft?.audiences ?? []),
  };
}

export function ClubOwnedTrainerForm({
  clubs,
  draft,
  home = "me",
  besideSave,
  onFirstBack,
}: {
  clubs: Array<{ slug: string; name: string }>;
  draft?: ClubTrainerDraft;
  home?: "me" | "admin";
  besideSave?: ReactNode;
  onFirstBack?: () => void;
}) {
  const router = useRouter();
  const clubSlug = draft?.clubSlug || clubs[0]?.slug || "";
  const [values, setValues] = useState(() => valuesFrom(draft));
  const [phone, setPhone] = useState(draft?.phone ?? "");
  const [hidePhone, setHidePhone] = useState(draft?.hidePhone ?? false);
  const [hideInstagram, setHideInstagram] = useState(draft?.hideInstagram ?? false);
  const [hideTelegram, setHideTelegram] = useState(draft?.hideTelegram ?? false);
  const [hideThreads, setHideThreads] = useState(draft?.hideThreads ?? false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [step, setStep] = useState<(typeof TRAINER_STEPS)[number]["id"]>(TRAINER_STEPS[0].id);
  const lastStep = step === TRAINER_STEPS[TRAINER_STEPS.length - 1].id;
  const rail = onFirstBack
    ? [{ id: "choice", label: "Как создать" }, ...TRAINER_STEPS]
    : [...TRAINER_STEPS];

  function payload() {
    return {
      ...values,
      phone,
      hidePhone,
      hideInstagram,
      hideTelegram,
      hideThreads,
      priceFrom: values.priceFrom,
      experienceYears: values.experienceYears,
    };
  }

  const photos = draft
    ? {
        initial: draft.photos,
        onUpload: async (image: string) => {
          const result = await addAdminTrainerPhotoFn({ data: { slug: draft.slug, image } });
          return result.photo;
        },
        onRemove: async (path: string) => {
          await removeAdminTrainerPhotoFn({ data: { slug: draft.slug, path } });
        },
        onReorder: async (paths: string[]) => {
          await reorderAdminTrainerPhotosFn({ data: { slug: draft.slug, paths } });
        },
      }
    : null;

  const certificates = draft
    ? {
        initial: draft.certificates,
        onUpload: async (file: { name: string; dataUrl: string }, caption: string) => {
          const result = (await addAdminTrainerCertificateFn({
            data: { slug: draft.slug, fileName: file.name, caption, dataUrl: file.dataUrl },
          })) as { certificate: TrainerCertificate };
          return result.certificate;
        },
        onCaption: async (path: string, caption: string) => {
          await updateAdminTrainerCertificateFn({ data: { slug: draft.slug, path, caption } });
        },
        onRemove: async (path: string) => {
          await removeAdminTrainerCertificateFn({ data: { slug: draft.slug, path } });
        },
      }
    : null;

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
          {draft.clubName} · {STATUS_LABEL[draft.status]}. Страница тренера ведётся клубом, вход клуба не меняется.
        </p>
      ) : null}
      <CabinetSteps
        steps={rail}
        current={step}
        onChange={(id) => {
          if (id === "choice") {
            onFirstBack?.();
            return;
          }
          setStep(id as (typeof TRAINER_STEPS)[number]["id"]);
        }}
      />
      <TrainerCardFields
        nick={draft?.slug}
        priceLabel="Сколько у меня стоит разовое занятие (персональная тренировка), BYN?"
        values={values}
        onChange={setValues}
        photos={photos}
        certificates={certificates}
        phone={{ linked: false, value: phone, onChange: setPhone }}
        hidePlaces
        section={step}
        contactHide={{
          phone: hidePhone,
          instagram: hideInstagram,
          telegram: hideTelegram,
          threads: hideThreads,
          onChange: (channel, hidden) => {
            if (channel === "phone") setHidePhone(hidden);
            if (channel === "instagram") setHideInstagram(hidden);
            if (channel === "telegram") setHideTelegram(hidden);
            if (channel === "threads") setHideThreads(hidden);
          },
        }}
      />
      {error ? <p className="cabinet-note">{error}</p> : null}
      {notice ? <p className="cabinet-note">{notice}</p> : null}
      {draft && !draft.canPublish ? (
        <p className="cabinet-note">Сначала подтвердите почту или телефон клуба.</p>
      ) : null}
      <CabinetStepNav
        onBack={
          step === TRAINER_STEPS[0].id
            ? onFirstBack
            : () => setStep(stepShift([...TRAINER_STEPS], step, -1) as (typeof TRAINER_STEPS)[number]["id"])
        }
        onNext={
          lastStep
            ? undefined
            : () => setStep(stepShift([...TRAINER_STEPS], step, 1) as (typeof TRAINER_STEPS)[number]["id"])
        }
      />
      {lastStep || draft ? (
        <div className="cabinet-form__actions">
          <button className="cabinet-form__submit" type="submit" disabled={pending}>
            {pending ? "Сохраняем…" : draft ? "Сохранить карточку" : "Создать тренера"}
          </button>
          {besideSave}
        </div>
      ) : null}
    </form>
  );
}

const FORM_CSS = `
.club-owned-trainer button { transition: transform 0.18s ease, background 0.18s ease, box-shadow 0.18s ease; }
.club-owned-trainer button:hover:not(:disabled) { transform: translateY(-1px); }
.club-owned-trainer button:active:not(:disabled) { transform: translateY(0) scale(0.98); }
.club-trainer-delete { gap: 8px; }
.club-trainer-delete svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.club-owned-trainer .cabinet-form__submit,
.club-owned-trainer .club-trainer-delete { white-space: nowrap; }
@media (max-width: 420px) {
  .club-owned-trainer .cabinet-form__submit,
  .club-owned-trainer .club-trainer-delete { padding: 0 12px; font-size: 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .club-owned-trainer button { transition: none; }
  .club-owned-trainer button:hover, .club-owned-trainer button:active { transform: none; }
}
`;
