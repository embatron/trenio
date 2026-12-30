import { useRouter } from "@tanstack/react-router";
import { useRef, useState, type ReactNode } from "react";

import {
  CabinetStepNav,
  CabinetSteps,
  cabinetNextLabel,
  canOpenCabinetStep,
  stepShift,
  type CabinetStep,
} from "@/components/cabinet-steps";
import { TrainerCardFields, trainerFilledSteps, type TrainerCardValues } from "@/components/trainer-card-fields";
import { authErrorMessage } from "@/lib/auth/errors";
import { reviewPlainText } from "@/lib/catalog/review-html";
import {
  addAdminTrainerCertificateFn,
  addAdminTrainerPhotoFn,
  removeAdminTrainerCertificateFn,
  removeAdminTrainerPhotoFn,
  reorderAdminTrainerPhotosFn,
  updateAdminTrainerCertificateFn,
} from "@/lib/admin/trainers";
import type { TrainerCertificate } from "@/lib/catalog/certificate-file";
import { visibleAccountEmail } from "@/lib/auth/pending-email";
import {
  createClubTrainerFn,
  saveClubTrainerFn,
  type ClubTrainerDraft,
} from "@/lib/clubs/owned-trainers";

const PUBLISH_STEP = { id: "trainer-publish", label: "Публикация" } as const satisfies CabinetStep;

type TrainerFormStep =
  | "trainer-photos"
  | "trainer-main"
  | "trainer-docs"
  | "trainer-work"
  | "trainer-contacts"
  | typeof PUBLISH_STEP.id;

function clubTrainerSteps(creating: boolean): CabinetStep[] {
  return [
    { id: "trainer-photos", label: "Фото", required: creating },
    { id: "trainer-main", label: "Основное", required: true },
    { id: "trainer-docs", label: "Документы", skippable: true },
    { id: "trainer-work", label: "Тренировки", skippable: true },
    { id: "trainer-contacts", label: "Контакты" },
  ];
}

function pendingPath(kind: "photo" | "certificate") {
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `/pending-${kind}/${id}`;
}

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
    email: visibleAccountEmail(draft?.email),
    formats: draft?.formats ?? [],
    audiences: draft?.audiences ?? [],
  };
}

export function ClubOwnedTrainerForm({
  clubs,
  draft,
  home = "me",
  besideSave,
  onFirstBack,
  publish,
}: {
  clubs: Array<{ slug: string; name: string }>;
  draft?: ClubTrainerDraft;
  home?: "me" | "admin";
  besideSave?: ReactNode;
  onFirstBack?: () => void;
  publish?: ReactNode;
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
  const creating = !draft;
  const [step, setStep] = useState<TrainerFormStep>("trainer-photos");
  const [photoCount, setPhotoCount] = useState(draft?.photos.length ?? 0);
  const [certificateCount, setCertificateCount] = useState(draft?.certificates.length ?? 0);
  const [skipDocs, setSkipDocs] = useState(false);
  const [skipWork, setSkipWork] = useState(false);
  const pendingPhotos = useRef<Array<{ path: string; image: string }>>([]);
  const pendingCertificates = useRef<Array<{ path: string; fileName: string; caption: string; dataUrl: string }>>([]);
  const steps = draft && publish ? [...clubTrainerSteps(false), PUBLISH_STEP] : clubTrainerSteps(creating);
  const publishing = step === PUBLISH_STEP.id;
  const lastStep = step === steps[steps.length - 1].id;
  const filledSteps = trainerFilledSteps({
    photos: photoCount,
    certificates: certificateCount,
    values,
    phone,
    publishFilled: Boolean(draft && publish),
  });
  const mainReady =
    Boolean(values.firstName.trim()) &&
    Boolean(values.headline.trim()) &&
    reviewPlainText(values.bio).length >= 10 &&
    values.sportSlugs.length > 0;
  const workFilled = filledSteps.includes("trainer-work");

  function stepReady(id: string, skipped = { docs: skipDocs, work: skipWork }) {
    if (id === "trainer-photos") return photoCount > 0;
    if (id === "trainer-main") return mainReady;
    if (id === "trainer-docs") return certificateCount > 0 || skipped.docs;
    if (id === "trainer-work") return workFilled || skipped.work;
    return true;
  }

  function goStep(id: TrainerFormStep, skipped = { docs: skipDocs, work: skipWork }) {
    if (creating && !canOpenCabinetStep(steps, id, step, (stepId) => stepReady(stepId, skipped))) return;
    setError(null);
    setStep(id);
  }

  function advance() {
    const skipped = { docs: skipDocs, work: skipWork };
    if (creating) {
      if (step === "trainer-photos" && photoCount < 1) {
        setError("Загрузите хотя бы одно фото.");
        return;
      }
      if (step === "trainer-main" && !mainReady) {
        setError(
          !values.firstName.trim()
            ? "Укажите имя."
            : !values.headline.trim()
              ? "Укажите заголовок."
              : reviewPlainText(values.bio).length < 10
                ? "Напишите, как представить тренера, хотя бы 10 символов."
                : "Выберите хотя бы один вид спорта.",
        );
        return;
      }
    }
    if (step === "trainer-docs" && certificateCount < 1) {
      skipped.docs = true;
      setSkipDocs(true);
    }
    if (step === "trainer-work" && !workFilled) {
      skipped.work = true;
      setSkipWork(true);
    }
    goStep(stepShift([...steps], step, 1) as TrainerFormStep, skipped);
  }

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
          setPhotoCount(result.photos.length);
          return result.photo;
        },
        onRemove: async (path: string) => {
          const result = await removeAdminTrainerPhotoFn({ data: { slug: draft.slug, path } });
          setPhotoCount(result.photos.length);
        },
        onReorder: async (paths: string[]) => {
          await reorderAdminTrainerPhotosFn({ data: { slug: draft.slug, paths } });
        },
      }
    : {
        initial: [] as string[],
        onUpload: async (image: string) => {
          const path = pendingPath("photo");
          pendingPhotos.current = [...pendingPhotos.current, { path, image }];
          setPhotoCount(pendingPhotos.current.length);
          return path;
        },
        onRemove: async (path: string) => {
          const target = path.split("?")[0];
          pendingPhotos.current = pendingPhotos.current.filter((item) => item.path !== target);
          setPhotoCount(pendingPhotos.current.length);
        },
        onReorder: async (paths: string[]) => {
          const order = new Map(pendingPhotos.current.map((item) => [item.path, item]));
          pendingPhotos.current = paths
            .map((item) => order.get(item.split("?")[0]))
            .filter((item): item is { path: string; image: string } => Boolean(item));
        },
      };

  const certificates = draft
    ? {
        initial: draft.certificates,
        onUpload: async (file: { name: string; dataUrl: string }, caption: string) => {
          const result = (await addAdminTrainerCertificateFn({
            data: { slug: draft.slug, fileName: file.name, caption, dataUrl: file.dataUrl },
          })) as { certificate: TrainerCertificate; certificates: TrainerCertificate[] };
          setCertificateCount(result.certificates.length);
          return result.certificate;
        },
        onCaption: async (path: string, caption: string) => {
          await updateAdminTrainerCertificateFn({ data: { slug: draft.slug, path, caption } });
        },
        onRemove: async (path: string) => {
          const result = (await removeAdminTrainerCertificateFn({
            data: { slug: draft.slug, path },
          })) as { certificates: TrainerCertificate[] };
          setCertificateCount(result.certificates.length);
        },
      }
    : {
        initial: [] as TrainerCertificate[],
        onUpload: async (file: { name: string; dataUrl: string }, caption: string) => {
          const path = pendingPath("certificate");
          pendingCertificates.current = [
            ...pendingCertificates.current,
            { path, fileName: file.name, caption, dataUrl: file.dataUrl },
          ];
          setCertificateCount(pendingCertificates.current.length);
          return { path, caption };
        },
        onCaption: async (path: string, caption: string) => {
          const target = path.split("?")[0];
          pendingCertificates.current = pendingCertificates.current.map((item) =>
            item.path === target ? { ...item, caption } : item,
          );
        },
        onRemove: async (path: string) => {
          const target = path.split("?")[0];
          pendingCertificates.current = pendingCertificates.current.filter((item) => item.path !== target);
          setCertificateCount(pendingCertificates.current.length);
        },
      };

  return (
    <form
      className="cabinet-form club-owned-trainer"
      onSubmit={(event) => {
        event.preventDefault();
        if (creating && photoCount < 1) {
          setStep("trainer-photos");
          setError("Загрузите хотя бы одно фото.");
          return;
        }
        if (!mainReady) {
          setStep("trainer-main");
          setError(
            !values.firstName.trim()
              ? "Укажите имя."
              : !values.headline.trim()
                ? "Укажите заголовок."
                : reviewPlainText(values.bio).length < 10
                  ? "Напишите, как представить тренера, хотя бы 10 символов."
                  : "Выберите хотя бы один вид спорта.",
          );
          return;
        }
        setPending(true);
        setError(null);
        const save = draft
          ? saveClubTrainerFn({ data: { ...payload(), slug: draft.slug } })
          : createClubTrainerFn({ data: clubSlug ? { ...payload(), clubSlug } : payload() });
        void save
          .then(async (result) => {
            if (!draft && result && "slug" in result && typeof result.slug === "string") {
              try {
                for (const photo of pendingPhotos.current) {
                  await addAdminTrainerPhotoFn({ data: { slug: result.slug, image: photo.image } });
                }
                for (const certificate of pendingCertificates.current) {
                  await addAdminTrainerCertificateFn({
                    data: {
                      slug: result.slug,
                      fileName: certificate.fileName,
                      caption: certificate.caption,
                      dataUrl: certificate.dataUrl,
                    },
                  });
                }
              } catch {
                // The card already exists. The edit page can add a file that did not save.
              }
              const nextClub =
                "clubSlug" in result && typeof result.clubSlug === "string" && result.clubSlug
                  ? result.clubSlug
                  : clubSlug;
              if (home === "admin" && nextClub) {
                await router.navigate({
                  to: "/admin/clubs/$slug/trainers/$trainerSlug",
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
      <CabinetSteps
        steps={steps}
        current={step}
        marked={filledSteps}
        ready={creating ? (id) => stepReady(id) : undefined}
        onChange={(id) => {
          goStep(id as TrainerFormStep);
        }}
      />
      {publishing ? (
        publish
      ) : (
        <TrainerCardFields
          nick={draft?.slug}
          priceLabel="Сколько у меня стоит персональная тренировка, BYN?"
          values={values}
          onChange={(next) => {
            setValues(next);
          }}
          photos={photos}
          certificates={certificates}
          phone={{
            linked: false,
            value: phone,
            onChange: (next) => {
              setPhone(next);
            },
          }}
          hidePlaces
          clubCreating={creating}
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
      )}
      {error ? <p className="cabinet-note">{error}</p> : null}
      {notice ? <p className="cabinet-note">{notice}</p> : null}
      <CabinetStepNav
        onBack={
          step === "trainer-photos"
            ? onFirstBack
            : () => goStep(stepShift([...steps], step, -1) as TrainerFormStep)
        }
        onNext={lastStep ? undefined : advance}
        nextLabel={
          creating
            ? cabinetNextLabel(
                steps.find((item) => item.id === step),
                step === "trainer-docs" ? certificateCount > 0 : step === "trainer-work" ? workFilled : true,
              )
            : "Далее"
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
