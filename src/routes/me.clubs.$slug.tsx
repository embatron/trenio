import {
  createFileRoute,
  Link,
  notFound,
  Outlet,
  redirect,
  useRouteContext,
  useRouter,
} from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { BelarusPhoneInput } from "@/components/belarus-phone-input";
import { CabinetStepNav, CabinetSteps, canOpenCabinetStep, stepShift, type CabinetStep } from "@/components/cabinet-steps";
import { ClubAddPlus, ClubEditorFold, ClubStepProvider, holdFold } from "@/components/club-fold";
import { ClubLogoField, ClubPhotoCaptions, type ClubPendingMedia } from "@/components/club-photo-captions";
import { clubMayWrite, type ClubWriter } from "@/lib/clubs/entity";
import {
  CLUB_QUESTION_LIMIT,
  MAX_CLUB_SPORTS,
  constrainClubPhoneInput,
  clubDraftsSettled,
  clubGroupBlank,
  clubPassBlank,
  clubQuestionBlank,
  clubQuestionIssue,
  newClubRowId,
  type ClubGroup,
  type ClubPass,
  type ClubQuestion,
} from "@/lib/clubs/rules";
import { clubProgram } from "@/lib/clubs/schedule";
import { trainerSportsFromSlugs } from "@/lib/catalog/sport-taxonomy";
import { CabinetModal, CabinetNotice } from "@/components/cabinet";
import { DialogCloseButton } from "@/components/dialog-close";
import { ReviewEditor } from "@/components/review-editor";
import { clubAboutHtml, reviewPlainText, reviewTextLength } from "@/lib/catalog/review-html";
import { ClubGroupEditor } from "@/components/club-group-editor";
import { ClubPassEditor } from "@/components/club-pass-editor";
import { ClubHistory } from "@/components/club-history";
import { ClubTrainerTags } from "@/components/club-trainer-pages";
import { SportEntityInput } from "@/components/sport-entity-input";
import { TrainerPlacesField } from "@/components/trainer-address-field";
import {
  addClubPhotoFn,
  addClubVideoFn,
  checkClubNickFn,
  createClubDraftFn,
  getOwnClubFn,
  saveClubPhotoCaptionFn,
  saveOwnClubFn,
  setAdminClubStatusFn,
  setOwnClubStatusFn,
  storeClubLogoFn,
} from "@/lib/clubs/functions";
import { listClubEditorTrainersFn, type ClubTrainerCard } from "@/lib/clubs/trainers";
import { canOwnerPublishClub, clubNick, clubNickFromPlace, clubNickIssue, clubRequiredIssues, CLUB_HEADLINE_MAX, CLUB_NAME_MAX, CLUB_NICK_MAX, type OwnClubRecord } from "@/lib/clubs/model";
import { BY_PHONE_COUNTRY_PREFIX } from "@/lib/auth/phone";
import { isStaff } from "@/lib/auth/roles";
import { AuthAlert, useAuthServerFn, useAuthSubmit } from "@/lib/auth/use-auth-form";
import { authErrorText } from "@/lib/auth/errors";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";
import type { TrainerPlace } from "@/lib/geo/schemas";

const CLUB_PAGE_BADGE = {
  draft: "Черновик",
  published: "Опубликована",
  hidden: "Скрыта",
  archived: "Черновик",
  declined: "Отклонён",
} as const;

const CLUB_PAGE_MODE = {
  published: "Опубликована",
  hidden: "Скрыта",
  draft: "Черновик",
} as const;

export const Route = createFileRoute("/me/clubs/$slug")({
  loader: async ({ params }) => {
    const club = await getOwnClubFn({ data: { slug: params.slug } });
    if (!club) throw notFound();
    if (club.slug !== params.slug) throw redirect({ to: "/me/clubs/$slug", params: { slug: club.slug } });
    const trainers = await listClubEditorTrainersFn({ data: { slug: params.slug } });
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
  const creating = !club.slug;
  const save = useAuthServerFn(saveOwnClubFn);
  const create = useAuthServerFn(createClubDraftFn);
  const setOwnStatus = useAuthServerFn(setOwnClubStatusFn);
  const setStaffStatus = useAuthServerFn(setAdminClubStatusFn);
  const setStatus = staff ? setStaffStatus : setOwnStatus;
  const router = useRouter();
  const { error, setError } = useAuthSubmit();
  const [statusPending, setStatusPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [name, setName] = useState(club.name);
  const [nick, setNick] = useState(club.slug);
  const [nickTouched, setNickTouched] = useState(() => {
    if (!club.slug) return false;
    const address = club.places.find((place) => place.address.trim())?.address ?? "";
    return club.slug !== clubNick(club.name) && club.slug !== clubNickFromPlace(club.name, club.city, address);
  });
  const [nickNote, setNickNote] = useState("");
  const [headline, setHeadline] = useState(club.headline);
  const [about, setAbout] = useState(() => clubAboutHtml(club.about));
  const [asked, setAsked] = useState<"published" | "hidden" | "draft" | null>(null);
  const [city, setCity] = useState(club.city);
  const [places, setPlaces] = useState<TrainerPlace[]>(club.onlineOnly ? [] : club.places);
  const [onlineOnly, setOnlineOnly] = useState(club.onlineOnly);
  const [sportSlugs, setSportSlugs] = useState(club.sports.map((sport) => sport.slug));
  const [hours, setHours] = useState(club.hours);
  const [questions, setQuestions] = useState<ClubQuestion[]>(club.questions);
  const [confirmQuestionId, setConfirmQuestionId] = useState<string | null>(null);
  const [passes, setPasses] = useState<ClubPass[]>(club.passes);
  const [groups, setGroups] = useState<ClubGroup[]>(club.groups);
  const [trainerRows, setTrainerRows] = useState(trainers);
  useEffect(() => {
    setTrainerRows(trainers);
  }, [trainers]);
  const savedPhones = club.contacts
    .filter((contact) => contact.kind === "phone")
    .map((contact) => contact.value);
  const accountPhone = club.accountPhone?.trim() ?? "";
  const accountEmail = club.accountEmail?.trim() ?? "";
  const [phones, setPhones] = useState(
    [0, 1].map((index) => savedPhones[index] ?? BY_PHONE_COUNTRY_PREFIX),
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
  const typedNick = nick.trim().toLowerCase();
  const localNickIssue = typedNick === club.slug ? null : clubNickIssue(nick);
  const nickIssue =
    localNickIssue || (nickNote && nickNote !== "Ник свободен." ? nickNote : "");
  const nickFree = !nickIssue && nickNote === "Ник свободен.";
  const nickMax = Math.max(CLUB_NICK_MAX, club.slug.length);

  function payload() {
    return {
      slug: club.slug,
      nick,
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
      audiences: club.audiences,
      formats: club.formats,
      amenities: club.amenities,
      hours,
      priceFrom: club.priceFrom,
      priceLabel: club.priceLabel,
      promotions: club.promotions,
      passes,
      groups,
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
  const draftKey = JSON.stringify(draftRef.current);
  if (savedKey.current === null) savedKey.current = draftKey;
  const dirty = draftKey !== savedKey.current;
  const listPath = staff ? "/admin/clubs" : "/me/clubs";
  const saveRef = useRef(save);
  saveRef.current = save;
  const createRef = useRef(create);
  createRef.current = create;
  const chain = useRef(Promise.resolve());
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveNote, setSaveNote] = useState("");
  const clubSteps: CabinetStep[] = [
    { id: "club-photos", label: "Галерея" },
    { id: "club-name", label: "Название, лого, направления", required: true },
    { id: "club-about", label: "О нас" },
    ...(!creating && (mayOpenTrainers || trainerRows.length > 0)
      ? [{ id: "club-trainers", label: "Тренеры клуба" }]
      : []),
    { id: "club-passes", label: "Абонементы и цены" },
    { id: "club-schedule", label: "Расписание и групповые занятия" },
    { id: "club-questions", label: "Вопросы (FAQ)" },
    { id: "club-place", label: "Адрес и контакты", required: true },
    ...(!creating ? [{ id: "club-publish", label: "Публикация" }] : []),
    ...(staff && !creating ? [{ id: "club-history", label: "История" }] : []),
  ];
  const pendingMedia = useRef<ClubPendingMedia[]>([]);
  const pendingLogo = useRef<string | null>(null);
  const addPhoto = useAuthServerFn(addClubPhotoFn);
  const addVideo = useAuthServerFn(addClubVideoFn);
  const saveCaption = useAuthServerFn(saveClubPhotoCaptionFn);
  const storeLogo = useAuthServerFn(storeClubLogoFn);
  const [step, setStep] = useState(clubSteps[0].id);
  const [galleryCount, setGalleryCount] = useState(creating ? 0 : club.photos.length);
  const [logoFilled, setLogoFilled] = useState(Boolean(club.logoPath));
  const stepIndex = Math.max(
    0,
    clubSteps.findIndex((item) => item.id === step),
  );
  const currentStep = clubSteps[stepIndex]?.id ?? clubSteps[0].id;
  const filledSteps = [
    galleryCount > 0 ? "club-photos" : "",
    name.trim() || headline.trim() || nick.trim() || logoFilled || sportSlugs.length > 0 ? "club-name" : "",
    reviewPlainText(about) ? "club-about" : "",
    trainerRows.length > 0 ? "club-trainers" : "",
    passes.some((item) => !clubPassBlank(item)) ? "club-passes" : "",
    groups.some((item) => !clubGroupBlank(item)) ? "club-schedule" : "",
    questions.some((item) => !clubQuestionBlank(item)) ? "club-questions" : "",
    city.trim() ||
    onlineOnly ||
    hours.trim() ||
    places.some((place) => place.address.trim()) ||
    filledContacts.length > 0
      ? "club-place"
      : "",
    creating ? "" : "club-publish",
  ].filter(Boolean);

  const nameReady = name.trim().length >= 2 && sportSlugs.length > 0 && !nickIssue;
  const placeReady =
    Boolean(city.trim()) &&
    (onlineOnly || places.some((place) => place.address.trim())) &&
    filledContacts.length > 0;

  function clubStepReady(id: string) {
    if (id === "club-name") return nameReady;
    if (id === "club-place") return placeReady;
    return true;
  }

  function goStep(id: string) {
    if (creating && !canOpenCabinetStep(clubSteps, id, currentStep, clubStepReady)) return;
    setError(null);
    setStep(id);
  }

  function advanceClub() {
    if (creating && currentStep === "club-name" && !nameReady) {
      setError(
        name.trim().length < 2
          ? "Укажите название клуба."
          : sportSlugs.length < 1
            ? "Выберите хотя бы одно направление."
            : nickIssue || "Проверьте ник.",
      );
      return;
    }
    if (creating && currentStep === "club-place" && !placeReady) {
      setError(issues[0] ?? "Заполните адрес и контакты.");
      return;
    }
    if (creating && stepIndex === clubSteps.length - 1) {
      if (!nameReady || !placeReady) {
        setError(issues[0] ?? "Заполните обязательные поля.");
        return;
      }
      saveCard();
      return;
    }
    goStep(stepShift(clubSteps, currentStep, 1));
  }

  function saveCard() {
    const data = draftRef.current;
    if (!clubDraftsSettled(data)) {
      setSaveState("error");
      setSaveNote("Допишите вопрос, абонемент или группу.");
      setError("Допишите вопрос, абонемент или группу.");
      return;
    }
    chain.current = chain.current.then(async () => {
      const next = draftRef.current;
      const key = JSON.stringify(next);
      if (!creating && key === savedKey.current) {
        setSaveState("saved");
        setSaveNote("Сохранено");
        return;
      }
      setSaveState("saving");
      setSaveNote("Сохраняем…");
      setError(null);
      try {
        if (creating) {
          const { slug: _slug, ...card } = next;
          const created = await createRef.current({ data: { ...card, cabinet: true } });
          try {
            for (const item of pendingMedia.current) {
              const uploaded =
                item.kind === "video"
                  ? await addVideo({ data: { slug: created.slug, video: item.dataUrl } })
                  : await addPhoto({ data: { slug: created.slug, image: item.dataUrl } });
              if (item.caption) {
                await saveCaption({
                  data: { slug: created.slug, index: uploaded.photos.length - 1, caption: item.caption },
                });
              }
            }
            if (pendingLogo.current) {
              await storeLogo({ data: { slug: created.slug, image: pendingLogo.current } });
            }
          } catch {
            // The card already exists. The editor can add a file that did not save.
          }
          await router.navigate({
            to: staff ? "/admin/clubs/$slug" : "/me/clubs/$slug",
            params: { slug: created.slug },
          });
          return;
        }
        const saved = await saveRef.current({ data: next });
        if (saved.slug !== club.slug) {
          await router.navigate({
            to: staff ? "/admin/clubs/$slug" : "/me/clubs/$slug",
            params: { slug: saved.slug },
          });
          return;
        }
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
  }

  useEffect(() => {
    if (nickTouched) return;
    const address = places.find((place) => place.address.trim())?.address ?? "";
    const base = name.trim().length >= 2 ? clubNick(name) : "";
    if (!base) return;
    const timer = window.setTimeout(() => {
      void checkClubNickFn({
        data: { nick: base, ...(club.slug ? { slug: club.slug } : {}), name, city, address },
      })
        .then((result) => setNick(result.free ? base : result.suggested))
        .catch(() => setNick(base));
    }, 280);
    return () => window.clearTimeout(timer);
  }, [city, club.slug, name, nickTouched, places]);

  useEffect(() => {
    if (!nick.trim()) {
      setNickNote("Укажите ник.");
      return;
    }
    setNickNote("");
    const timer = window.setTimeout(() => {
      void checkClubNickFn({ data: { nick, ...(club.slug ? { slug: club.slug } : {}) } })
        .then((result) => setNickNote(result.message))
        .catch(() => setNickNote(""));
    }, 280);
    return () => window.clearTimeout(timer);
  }, [club.slug, nick]);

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

  useEffect(() => {
    if (!confirmQuestionId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirmQuestionId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmQuestionId]);

  function changeStatus(status: "published" | "hidden" | "draft" | "declined") {
    setStatusPending(true);
    setError(null);
    const pending =
      status === "declined"
        ? setStaffStatus({ data: { slug: club.slug, status } })
        : setStatus({ data: { slug: club.slug, status } });
    void pending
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

  function askStatus(status: "published" | "hidden" | "draft") {
    if (statusPending || status === club.status) return;
    if (status === "published" && (issues.length > 0 || (!staff && !canOwnerPublishClub(club))))
      return;
    setError(null);
    setAsked(status);
  }

  return (
    <section className="cabinet-card">
      <Link className="club-editor-back" to={listPath}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15 6 9 12l6 6" />
        </svg>
        Назад
      </Link>
      <h2>{creating ? "Новый клуб" : club.name}</h2>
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
      <form
        className="cabinet-form club-sheet"
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        <CabinetSteps
          steps={clubSteps}
          current={currentStep}
          onChange={goStep}
          marked={filledSteps}
          ready={creating ? clubStepReady : undefined}
        />
        <ClubStepProvider step={currentStep}>
        {creating ? (
          <ClubPhotoCaptions
            slug=""
            photos={[]}
            heading="Галерея"
            onPending={(items) => {
              pendingMedia.current = items;
            }}
            onCount={setGalleryCount}
          />
        ) : (
          <ClubPhotoCaptions
            slug={club.slug}
            photos={club.photos}
            heading="Галерея"
            onCount={setGalleryCount}
          />
        )}
        <AuthAlert message={error} />
        <ClubEditorFold
          id="club-name"
          title="Логотип и название"
          aside={headline.trim() ? <span className="club-edit-fold__hint">{headline.trim()}</span> : null}
        >
          {creating ? (
            <ClubLogoField
              slug=""
              logoPath=""
              trusted={false}
              onPending={(image) => {
                pendingLogo.current = image;
              }}
              onFilled={setLogoFilled}
            />
          ) : (
            <ClubLogoField
              slug={club.slug}
              logoPath={club.logoPath}
              trusted={club.trusted === true}
              onFilled={setLogoFilled}
            />
          )}
          <label>
            <span className="cabinet-form__label-row">
              <span>Название клуба</span>
              <span className="club-sport-count">
                {name.length} из {CLUB_NAME_MAX}
              </span>
            </span>
            <input
              required
              maxLength={CLUB_NAME_MAX}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            <span className="cabinet-form__label-row">
              <span>Ник</span>
              <span className="club-sport-count">
                {nick.length} из {nickMax}
              </span>
            </span>
            <input
              className={nickFree ? "is-free" : undefined}
              value={nick}
              maxLength={nickMax}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={nickIssue ? true : undefined}
              aria-describedby={nickIssue || nickFree ? "club-nick-check" : undefined}
              onChange={(event) => {
                setNickTouched(true);
                setNick(event.target.value.toLowerCase());
              }}
            />
            {nickIssue ? (
              <span className="cabinet-form__error" id="club-nick-check">
                {nickIssue}
              </span>
            ) : nickFree ? (
              <span className="cabinet-form__ok" id="club-nick-check">
                Ник свободен.
              </span>
            ) : null}
          </label>
          <label>
            <span className="cabinet-form__label-row">
              <span>Заголовок</span>
              <span className="club-sport-count">
                {headline.length} из {CLUB_HEADLINE_MAX}
              </span>
            </span>
            <input
              value={headline}
              maxLength={CLUB_HEADLINE_MAX}
              onChange={(event) => setHeadline(event.target.value)}
            />
          </label>
          <div>
            <div className="club-sport-title">
              <span className="cabinet-media__label is-required">Направления</span>
              <span className="club-sport-count">
                {sportSlugs.length} из {MAX_CLUB_SPORTS}
              </span>
            </div>
            <SportEntityInput
              value={sportSlugs}
              max={MAX_CLUB_SPORTS}
              onChange={(next) => {
                setSportSlugs(next);
              }}
            />
          </div>
        </ClubEditorFold>
        <ClubEditorFold id="club-about" title="О нас">
          <ReviewEditor
            value={about}
            placeholder="Расскажите о клубе"
            invalid={reviewTextLength(about) > 4000}
            blocks
            onChange={(html) => {
            setAbout(html);
          }}
          />
          <p className="cabinet-note" aria-live="polite">
            {reviewTextLength(about)} из 4000
          </p>
        </ClubEditorFold>
        {!creating && (mayOpenTrainers || trainerRows.length > 0) ? (
          <ClubEditorFold id="club-trainers" title="Тренеры клуба">
            <ClubTrainerTags
              slug={club.slug}
              home={staff ? "admin" : "me"}
              trainers={trainerRows}
              canEdit={mayOpenTrainers}
              staff={staff}
              onReorder={(rows) => {
                setTrainerRows(rows);
              }}
            />
          </ClubEditorFold>
        ) : null}
        <ClubPassEditor
          id="club-passes"
          title="Абонементы и цены"
          passes={passes}
          onChange={(next) => {
            setPasses(next);
          }}
        />
        <ClubGroupEditor
          id="club-schedule"
            title="Группы и расписание"
            groups={groups}
            preview={clubProgram({
              sports: trainerSportsFromSlugs(sportSlugs).sports,
              audiences: club.audiences,
              formats: club.formats,
              hours,
            })}
            trainers={trainerRows
              .filter(
                (trainer) =>
                  trainer.linkStatus === "active" && trainer.status === "published",
              )
              .map((trainer) => ({
              slug: trainer.slug,
              name: trainer.name,
              firstName: trainer.firstName,
              lastName: trainer.lastName,
              photo: trainer.avatarPath,
              sports: trainer.sports
                .split(",")
                .map((label) => label.trim())
                .filter(Boolean)
                .map((label) => ({ label })),
            }))}
            onChange={(next) => {
              setGroups(next);
            }}
          />
        <ClubEditorFold
          id="club-questions"
          title="Вопросы и ответы"
          aside={
            questions.length < CLUB_QUESTION_LIMIT ? (
              <ClubAddPlus
                label="Добавить вопрос"
                onClick={(event) => {
                  holdFold(event);
                  setQuestions((rows) => [
                    ...rows,
                    { id: newClubRowId(), question: "", answer: "" },
                  ]);
                }}
              />
            ) : null
          }
        >
          {questions.map((item, index) => (
            <div key={item.id} className="club-repeat">
              <label>
                <span>Вопрос *</span>
                <input
                  value={item.question}
                  maxLength={120}
                  required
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
                <span>Ответ *</span>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={item.answer}
                  required
                  onChange={(event) =>
                    setQuestions((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, answer: event.target.value } : row,
                      ),
                    )
                  }
                />
              </label>
              {!clubQuestionBlank(item) && clubQuestionIssue(item) ? (
                <p className="cabinet-form__error" role="alert">
                  {clubQuestionIssue(item)}
                </p>
              ) : null}
              <div className="club-repeat__actions">
                <button
                  type="button"
                  className="cabinet-form__ghost club-repeat__remove"
                  onClick={() => setConfirmQuestionId(item.id)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 7h16" />
                    <path d="M10 7V5h4v2" />
                    <path d="M6 7l1 13h10l1-13" />
                    <path d="M10 11v6M14 11v6" />
                  </svg>
                  Удалить вопрос
                </button>
              </div>
            </div>
          ))}
          {questions.length < CLUB_QUESTION_LIMIT ? (
            <button
              type="button"
              className="club-list-add club-list-add--row"
              aria-label="Добавить вопрос"
              onClick={() => {
                setQuestions((rows) => [...rows, { id: newClubRowId(), question: "", answer: "" }]);
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          ) : null}
        </ClubEditorFold>
        <ClubEditorFold id="club-place" title="Адрес и контакты">
          <TrainerPlacesField
            city={city}
            places={places}
            maxPlaces={1}
            cityRequired={!onlineOnly}
            onChange={(next) => {
              if (next.city !== undefined) setCity(next.city);
              if (next.places !== undefined) setPlaces(next.places);
            }}
          />
          <label>
            <span>Время работы</span>
            <textarea
              rows={3}
              value={hours}
              onChange={(event) => setHours(event.target.value)}
              placeholder="Пн–вс, 7:00–23:00"
            />
          </label>
          <div className="cabinet-form__row">
            {phones.map((phone, index) => (
              <label key={index}>
                <span>Телефон {index + 1}</span>
                <BelarusPhoneInput
                  value={phone}
                  constrain={constrainClubPhoneInput}
                  placeholder={index === 0 && accountPhone ? accountPhone : undefined}
                  onValue={(value) =>
                    setPhones((current) =>
                      current.map((item, itemIndex) => (itemIndex === index ? value : item)),
                    )
                  }
                />
                {index === 0 && accountPhone && phone.trim() === BY_PHONE_COUNTRY_PREFIX ? (
                  <span className="cabinet-note">{accountPhone}</span>
                ) : null}
              </label>
            ))}
          </div>
          <div className="cabinet-form__row">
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
          </div>
          <div className="cabinet-form__row">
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
                placeholder={accountEmail || "club@example.com"}
              />
            </label>
          </div>
        </ClubEditorFold>
        {creating ? null : (
        <ClubEditorFold
          id="club-publish"
          title="Публикация"
          aside={
            <span className={`cabinet-status cabinet-status--${club.status}`}>
              {CLUB_PAGE_BADGE[club.status]}
            </span>
          }
        >
          {club.status === "declined" && !staff ? (
            <p className="cabinet-note">Клуб отклонён. Вернуть его может сотрудник.</p>
          ) : mayPublish ? (
            <fieldset className="publish-pick" disabled={statusPending}>
              <legend>Статус страницы</legend>
              <div className="publish-pick__row" role="group" aria-label="Статус страницы">
                {(Object.keys(CLUB_PAGE_MODE) as Array<keyof typeof CLUB_PAGE_MODE>).map((mode) => {
                  const on = club.status === mode;
                  return (
                    <label
                      key={mode}
                      className={`publish-pick__option is-${mode}${on ? " is-on" : ""}`}
                    >
                      <input type="checkbox" checked={on} onChange={() => askStatus(mode)} />
                      <span className="publish-pick__box" aria-hidden="true" />
                      <span>{CLUB_PAGE_MODE[mode]}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ) : null}
          {mayPublish && issues.length > 0 ? (
            <p className="cabinet-note">До публикации: {issues.join(" ")}</p>
          ) : null}
          {mayPublish && !staff && !canOwnerPublishClub(club) ? (
            <p className="cabinet-note">Чтобы опубликовать, подтвердите хотя бы один контакт.</p>
          ) : null}
          {staff && club.status !== "declined" ? (
            <button
              type="button"
              className="cabinet-form__ghost"
              disabled={statusPending}
              onClick={() => changeStatus("declined")}
            >
              Отклонить
            </button>
          ) : null}
          {asked ? (
            <CabinetModal
              onClick={() => {
                if (!statusPending) setAsked(null);
              }}
            >
              <div
                className="cabinet-modal__card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="club-status-title"
                onClick={(event) => event.stopPropagation()}
              >
                <DialogCloseButton disabled={statusPending} onClick={() => setAsked(null)} />
                <h2 id="club-status-title">Сохранить статус?</h2>
                <p>
                  Страница станет «{CLUB_PAGE_MODE[asked]}». В каталоге она{" "}
                  {asked === "published" ? "будет видна" : "не будет видна"}.
                </p>
                <div className="cabinet-modal__actions">
                  <button
                    type="button"
                    className="cabinet-form__submit"
                    onClick={() => changeStatus(asked)}
                    disabled={statusPending}
                  >
                    {statusPending ? "Сохранение…" : "Сохранить"}
                  </button>
                  <button
                    type="button"
                    className="cabinet-form__ghost"
                    onClick={() => setAsked(null)}
                    disabled={statusPending}
                  >
                    Отмена
                  </button>
                </div>
              </div>
            </CabinetModal>
          ) : null}
        </ClubEditorFold>
        )}
        {staff && !creating ? (
          <ClubEditorFold id="club-history" title="История">
            <ClubHistory slug={club.slug} />
          </ClubEditorFold>
        ) : null}
        </ClubStepProvider>
        <CabinetStepNav
          onBack={stepIndex > 0 ? () => goStep(stepShift(clubSteps, currentStep, -1)) : undefined}
          onNext={
            stepIndex < clubSteps.length - 1 || creating
              ? creating
                ? advanceClub
                : () => goStep(stepShift(clubSteps, currentStep, 1))
              : undefined
          }
          nextLabel={creating && stepIndex === clubSteps.length - 1 ? "Создать клуб" : "Далее"}
        />
        {dirty && !(creating && stepIndex === clubSteps.length - 1) ? (
          <div className="club-sheet-save">
            <button
              type="button"
              className="cabinet-form__submit"
              disabled={saveState === "saving"}
              onClick={saveCard}
            >
              {saveState === "saving" ? "Сохранение…" : "Сохранить"}
            </button>
          </div>
        ) : null}
      </form>
      {notice ? (
        <CabinetNotice title="Готово" message={notice} onClose={() => setNotice(null)} />
      ) : null}
      {confirmQuestionId ? (
        <CabinetModal onClick={() => setConfirmQuestionId(null)}>
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="club-question-remove-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton onClick={() => setConfirmQuestionId(null)} />
            <h2 id="club-question-remove-title">Удалить вопрос?</h2>
            <p>
              Вопрос «
              {questions.find((item) => item.id === confirmQuestionId)?.question.trim() || "Новый вопрос"}
              » пропадёт из списка.
            </p>
            <div className="cabinet-modal__actions">
              <button
                type="button"
                className="cabinet-form__submit"
                onClick={() => {
                  setQuestions((rows) => rows.filter((row) => row.id !== confirmQuestionId));
                  setConfirmQuestionId(null);
                }}
              >
                Удалить
              </button>
              <button
                type="button"
                className="cabinet-form__ghost"
                onClick={() => setConfirmQuestionId(null)}
              >
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
    </section>
  );
}
