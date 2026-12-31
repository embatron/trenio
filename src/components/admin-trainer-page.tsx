import { Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import { AccountSeal } from "@/components/account-seal";
import { CabinetModal } from "@/components/cabinet";
import { SessionStatusMark } from "@/components/club-status-mark";
import { CabinetStepNav, CabinetSteps, stepShift } from "@/components/cabinet-steps";

import { TablePager, useTablePage } from "@/components/table-pager";
import { TrainerCardFields, trainerCardSteps, trainerFilledSteps, type TrainerCardValues } from "@/components/trainer-card-fields";
import { TrainerName } from "@/components/trainer-name";
import { TrainerOverviewRating } from "@/components/trainer-cabinet-pulse";
import { cabinetInstagram } from "@/lib/catalog/trainer-contact-cross";
import { pageStatusOf, type OwnTrainerProfile } from "@/lib/catalog/trainer-own";
import { displayAccountLogin } from "@/lib/auth/login-name";
import { visibleAccountEmail } from "@/lib/auth/pending-email";
import { joinTrainerName } from "@/lib/catalog/trainer-name";
import {
  addAdminTrainerCertificateFn,
  updateAdminTrainerCertificateFn,
  addAdminTrainerPhotoFn,
  confirmAdminTrainerPhoneCodeFn,
  removeAdminTrainerCertificateFn,
  removeAdminTrainerPhotoFn,
  reorderAdminTrainerPhotosFn,
  requestAdminTrainerPhoneCodeFn,
  getAdminTrainerDetailFn,
  saveAdminTrainerFn,
  TRAINER_PAGE_STATUSES,
  TRAINER_PUBLISH_LABEL,
  TRAINER_STAFF_STATUSES,
  type AdminTrainer,
  type AdminTrainerDetail,
  type TrainerPublishStatus,
} from "@/lib/admin/trainers";
import { authErrorMessage } from "@/lib/auth/errors";
import type { TrainerPlace } from "@/lib/geo/schemas";
import type { TrainerCertificate } from "@/lib/catalog/certificate-file";
import { ROLE_LABELS } from "@/lib/auth/roles";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import type { UserRole } from "@/lib/auth/types";

const TABS = [
  { id: "profile", label: "Профиль" },
  { id: "logins", label: "Входы" },
  { id: "logs", label: "Логи" },
  { id: "history", label: "История" },
  { id: "facts", label: "Данные" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type Draft = Omit<AdminTrainer, "catalog" | "account">;

const when = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatWhen(value: string) {
  return value ? when.format(new Date(value)) : "—";
}

function draftFrom(trainer: AdminTrainer): Draft {
  const { catalog: _catalog, account: _account, ...fields } = trainer;
  return {
    ...fields,
    avatarPath: fields.avatarPath.split("?")[0],
    priceFrom: trainer.priceFrom != null && trainer.priceFrom >= 1 ? trainer.priceFrom : null,
    experienceYears: trainer.experienceYears >= 1 ? trainer.experienceYears : 0,
  };
}

function pulseProfile(detail: AdminTrainerDetail): OwnTrainerProfile {
  const trainer = detail.trainer;
  const pageStatus = pageStatusOf(trainer.status);
  return {
    firstName: trainer.firstName,
    lastName: trainer.lastName,
    headline: trainer.headline,
    bio: trainer.bio,
    about: trainer.about,
    sportSlugs: trainer.sportSlugs,
    city: trainer.city,
    district: trainer.district,
    places: trainer.places,
    priceFrom: trainer.priceFrom,
    phone: trainer.phone,
    instagram: cabinetInstagram({
      instagramUrl: trainer.instagram,
      instagramHandle: trainer.instagramHandle,
      createdSource: detail.stats.createdSource,
    }),
    telegram: trainer.telegram,
    threads: trainer.threads,
    email: visibleAccountEmail(trainer.account?.email || trainer.email),
    experienceYears: trainer.experienceYears,
    formats: trainer.formats,
    audiences: trainer.audiences,
    avatarPath: trainer.avatarPath,
    slug: trainer.slug,
    photos: detail.photos,
    certificates: detail.certificates,
    phoneVerified: trainer.account?.phoneVerified ?? false,
    emailVerified: trainer.account?.emailVerified ?? false,
    verified: trainer.verified,
    telegramVerified: detail.stats.telegramVerified,
    createdSource: detail.stats.createdSource,
    hidePhone: false,
    hideInstagram: false,
    hideTelegram: false,
    hideThreads: false,
    hideEmail: false,
    offerAccepted: trainer.offerAccepted,
    privacyAccepted: false,
    status: pageStatus === "published" || pageStatus === "hidden" || pageStatus === "archived" ? pageStatus : "archived",
    pageStatus,
    publishAsked: trainer.publishAsked,
  };
}

function ListAction({ onDismiss }: { onDismiss?: () => void }) {
  if (onDismiss) {
    return <button type="button" className="cabinet-form__ghost" onClick={onDismiss}>К списку</button>;
  }
  return <Link className="cabinet-form__ghost" to="/admin/trainers">К списку</Link>;
}

export function TrainerEditDialog({ slug, onClose }: { slug: string; onClose: () => void }) {
  const load = useAuthServerFn(getAdminTrainerDetailFn);
  const [detail, setDetail] = useState<AdminTrainerDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void load({ data: { slug } })
      .then((result) => {
        if (cancelled) return;
        if (!result) setError("Карточка не найдена.");
        else setDetail(result);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(authErrorMessage(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [load, slug]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector(".avatar-crop-modal")) return;
      if (document.querySelectorAll(".cabinet-modal").length > 1) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <CabinetModal className="cabinet-modal--trainer" onClick={onClose}>
      <div
        className="trainer-edit-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Редактирование профиля"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="cabinet-icon-btn trainer-edit-dialog__close" aria-label="Закрыть" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        {error ? <p className="cabinet-empty">{error}</p> : null}
        {detail ? <AdminTrainerPage key={detail.trainer.slug} detail={detail} onDismiss={onClose} /> : null}
        {!detail && !error ? (
          <div className="trainer-edit-skeleton" role="status">
            <span className="trenio-shimmer__label">Загрузка карточки</span>
            <div className="trainer-edit-skeleton__photo trenio-shimmer" />
            <div className="trainer-edit-skeleton__lines">
              <span className="skeleton-line trenio-shimmer" />
              <span className="skeleton-line skeleton-line--short trenio-shimmer" />
              <span className="skeleton-line trenio-shimmer" />
              <span className="skeleton-line skeleton-line--price trenio-shimmer" />
            </div>
          </div>
        ) : null}
        {error ? (
          <div className="cabinet-form__actions">
            <ListAction onDismiss={onClose} />
          </div>
        ) : null}
      </div>
    </CabinetModal>
  );
}

export function AdminTrainerPage({ detail, onDismiss }: { detail: AdminTrainerDetail; onDismiss?: () => void }) {
  const router = useRouter();
  const save = useAuthServerFn(saveAdminTrainerFn);
  const addPhoto = useAuthServerFn(addAdminTrainerPhotoFn);
  const removePhoto = useAuthServerFn(removeAdminTrainerPhotoFn);
  const reorderPhotos = useAuthServerFn(reorderAdminTrainerPhotosFn);
  const addCertificate = useAuthServerFn(addAdminTrainerCertificateFn);
  const updateCertificate = useAuthServerFn(updateAdminTrainerCertificateFn);
  const removeCertificate = useAuthServerFn(removeAdminTrainerCertificateFn);
  const requestPhone = useAuthServerFn(requestAdminTrainerPhoneCodeFn);
  const confirmPhone = useAuthServerFn(confirmAdminTrainerPhoneCodeFn);
  const [tab, setTab] = useState<TabId>("profile");
  const [gap, setGap] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(detail.trainer));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const cardSteps = trainerCardSteps({ contacts: Boolean(onDismiss) });
  const [cardStep, setCardStep] = useState(cardSteps[0].id);
  const [photoCount, setPhotoCount] = useState(detail.photos.length);
  const [certificateCount, setCertificateCount] = useState(detail.certificates.length);
  const cardStepIndex = Math.max(0, cardSteps.findIndex((item) => item.id === cardStep));
  const currentCardStep = cardSteps[cardStepIndex]?.id ?? cardSteps[0].id;
  const filledSteps = trainerFilledSteps({
    photos: photoCount,
    certificates: certificateCount,
    values: draft,
    phone: detail.trainer.account?.phone || draft.phone,
  });
  const { facts } = detail;

  function goCardStep(id: string) {
    if (!cardSteps.some((item) => item.id === id)) return;
    setCardStep(id as (typeof cardSteps)[number]["id"]);
  }
  const logins = useTablePage(detail.logins);
  const logs = useTablePage(detail.logs);

  useEffect(() => {
    if (tab !== "profile" || !gap) return;
    document.getElementById(gap)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setGap(null);
  }, [tab, gap]);

  function setField<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function cardFields(
    mode: "full" | "profile" | "contacts",
    options?: { self?: boolean; nickFirst?: boolean; leading?: ReactNode; stepped?: boolean },
  ) {
    return (
      <TrainerCardFields
        nick={draft.slug}
        nickFirst={options?.nickFirst}
        self={options?.self}
        mode={mode}
        leading={options?.leading}
        section={options?.stepped ? currentCardStep : undefined}
        values={draft}
        onChange={(values: TrainerCardValues) => {
          setDraft((current) => ({
            ...current,
            ...values,
            fullName: joinTrainerName(values.firstName, values.lastName),
          }));
        }}
        photos={{
          initial: detail.photos,
          onUpload: async (image) => {
            const result = await addPhoto({ data: { slug: draft.slug, image } }) as { photo: string; photos: string[] };
            setPhotoCount(result.photos.length);
            return result.photo;
          },
          onRemove: async (path) => {
            const result = await removePhoto({ data: { slug: draft.slug, path } }) as { photos: string[] };
            setPhotoCount(result.photos.length);
          },
          onReorder: async (paths) => {
            await reorderPhotos({ data: { slug: draft.slug, paths } });
          },
        }}
        certificates={{
          initial: detail.certificates,
          onUpload: async (file, caption) => {
            const result = await addCertificate({ data: { slug: draft.slug, fileName: file.name, caption, dataUrl: file.dataUrl } }) as { certificate: TrainerCertificate; certificates: TrainerCertificate[] };
            setCertificateCount(result.certificates.length);
            return result.certificate;
          },
          onCaption: async (path, caption) => {
            await updateCertificate({ data: { slug: draft.slug, path, caption } });
          },
          onRemove: async (path) => {
            const result = await removeCertificate({ data: { slug: draft.slug, path } }) as { certificates: TrainerCertificate[] };
            setCertificateCount(result.certificates.length);
          },
        }}
        phone={detail.trainer.account ? {
          linked: true,
          value: detail.trainer.account.phone || draft.phone,
          verified: detail.trainer.account.phoneVerified,
          onRequest: async (phone) => (await requestPhone({ data: { slug: draft.slug, phone } })) as { message: string; already?: boolean; devCode?: string },
          onConfirm: async (phone, code) => (await confirmPhone({ data: { slug: draft.slug, phone, code } })) as { message: string },
          onVerified: () => {
            void router.invalidate();
          },
        } : {
          linked: false,
          value: draft.phone,
          onChange: (phone) => setField("phone", phone),
        }}
      />
    );
  }

  const staffStatus = (
          <>
            <label id={onDismiss ? "trainer-page-status" : undefined}>
              <span>Статус</span>
              <select value={draft.status} onChange={(event) => setField("status", event.target.value as TrainerPublishStatus)}>
                <optgroup label="Страница">
                  {TRAINER_PAGE_STATUSES.map((status) => (
                    <option key={status} value={status}>{TRAINER_PUBLISH_LABEL[status]}</option>
                  ))}
                </optgroup>
                <optgroup label="Для сотрудников">
                  {TRAINER_STAFF_STATUSES.map((status) => (
                    <option key={status} value={status}>{TRAINER_PUBLISH_LABEL[status]}</option>
                  ))}
                </optgroup>
              </select>
            </label>
            <label>
              <span className="cabinet-verify-label">
                Верификация
                <AccountSeal trusted={draft.trusted} className="cabinet-verify__seal" />
              </span>
              <select
                value={draft.verified ? "yes" : "no"}
                onChange={(event) => setField("verified", event.target.value === "yes")}
              >
                <option value="yes">Пройдена</option>
                <option value="no">Не пройдена</option>
              </select>
            </label>
          </>
  );

  const saveNote = (
    <>
      <p className="cabinet-note">
        <a href={`/trainers/${draft.slug}?src=catalog`} target="_blank" rel="noopener noreferrer">Открыть карточку в каталоге</a>
      </p>
      {error ? <p className="cabinet-form__error">{error}</p> : null}
      {saved ? <p className="cabinet-form__ok">{saved}</p> : null}
    </>
  );

  function openGap(hash?: string) {
    setTab("profile");
    const target = hash || (onDismiss ? "trainer-contacts" : "trainer-contact-block");
    if (cardSteps.some((item) => item.id === target)) goCardStep(target);
    setGap(onDismiss && target === "trainer-contact-block" ? "trainer-contacts" : target);
  }

  function scrollTab(node: ReactNode) {
    if (!onDismiss) return node;
    return (
      <>
        <div className="trainer-edit-scroll">{node}</div>
        <div className="cabinet-form__actions">
          <ListAction onDismiss={onDismiss} />
        </div>
      </>
    );
  }

  const overview = (
    <TrainerOverviewRating
      trainer={pulseProfile(detail)}
      views={detail.stats.views}
      ratings={{ [detail.trainer.slug]: detail.stats.rating }}
      scope="staff"
      onStep={(hash) => openGap(hash ?? (onDismiss ? "trainer-contacts" : "trainer-contact-block"))}
    />
  );

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.sportSlugs.length < 1) {
      setCardStep("trainer-main");
      setError("Выберите хотя бы один вид спорта.");
      return;
    }
    setPending(true);
    setError(null);
    setSaved(null);
    void save({
      data: {
        id: draft.id,
        slug: draft.slug,
        status: draft.status,
        verified: draft.verified,
        firstName: draft.firstName,
        lastName: draft.lastName,
        headline: draft.headline,
        bio: draft.bio,
        about: draft.about,
        sportSlugs: draft.sportSlugs,
        city: draft.city,
        district: draft.district,
        places: draft.places,
        priceFrom: draft.priceFrom,
        phone: draft.phone,
        instagram: draft.instagram,
        telegram: draft.telegram,
        threads: draft.threads,
        email: draft.email,
        experienceYears: draft.experienceYears,
        formats: draft.formats,
        audiences: draft.audiences,
      },
    })
      .then((result) => {
        const payload = result as { places: TrainerPlace[]; message?: string };
        setDraft((current) => ({ ...current, places: payload.places }));
        setSaved(payload.message ?? "Профиль сохранён.");
        return router.invalidate();
      })
      .catch((err: unknown) => setError(authErrorMessage(err)))
      .finally(() => setPending(false));
  }

  const saveActions = (
    <div className="cabinet-form__actions">
      <button className="cabinet-form__submit" type="submit" disabled={pending}>{pending ? "Сохранение…" : "Сохранить"}</button>
      <ListAction onDismiss={onDismiss} />
    </div>
  );

  const pageProfile = (
    <form className="admin-trainer-sheet" onSubmit={saveProfile}>
      <article className="cabinet-card" id="trainer-name">
        <h2>Имя и заголовок</h2>
        <div className="cabinet-form">
          <label>
            <span>Заголовок страницы</span>
            <input
              name="headline"
              required
              value={draft.headline}
              maxLength={200}
              placeholder="Фитнес-тренер"
              onChange={(event) => setField("headline", event.target.value)}
            />
          </label>
          <div className="cabinet-form__row">
            <label>
              <span>Имя</span>
              <input
                required
                value={draft.firstName}
                maxLength={100}
                autoComplete="given-name"
                onChange={(event) => {
                  const firstName = event.target.value;
                  setDraft((current) => ({
                    ...current,
                    firstName,
                    fullName: joinTrainerName(firstName, current.lastName),
                  }));
                }}
              />
            </label>
            <label>
              <span>Фамилия</span>
              <input
                value={draft.lastName}
                maxLength={100}
                autoComplete="family-name"
                onChange={(event) => {
                  const lastName = event.target.value;
                  setDraft((current) => ({
                    ...current,
                    lastName,
                    fullName: joinTrainerName(current.firstName, lastName),
                  }));
                }}
              />
            </label>
          </div>
        </div>
      </article>
      <article className="cabinet-card" id="trainer-page-status">
        <h2>Страница</h2>
        <div className="cabinet-form">{staffStatus}</div>
      </article>
      <article className="cabinet-card" id="trainer-contact-block">
        <h2>Контакты</h2>
        <div className="cabinet-form">{cardFields("contacts")}</div>
      </article>
      <article className="cabinet-card">
        <h2>Моя страница</h2>
        <div className="cabinet-form">
          <CabinetSteps steps={cardSteps} current={currentCardStep} marked={filledSteps} onChange={goCardStep} />
          {cardFields("profile", { self: true, nickFirst: true, stepped: true })}
          <CabinetStepNav
            onBack={cardStepIndex > 0 ? () => goCardStep(stepShift(cardSteps, currentCardStep, -1)) : undefined}
            onNext={
              cardStepIndex < cardSteps.length - 1
                ? () => goCardStep(stepShift(cardSteps, currentCardStep, 1))
                : undefined
            }
            nextLabel="Далее"
          />
          {saveNote}
          {saveActions}
        </div>
      </article>
    </form>
  );

  return (
    <>
    {onDismiss ? null : overview}
    <article className={onDismiss ? "cabinet-card trainer-edit-card" : "cabinet-card"}>
      {onDismiss ? (
        <h2>
          {draft.firstName || draft.lastName ? (
            <TrainerName firstName={draft.firstName} lastName={draft.lastName} />
          ) : (
            draft.slug
          )}
        </h2>
      ) : null}
      <div className="cabinet-tabs" role="tablist" aria-label="Карточка тренера">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {onDismiss && tab === "profile" ? (
        <form className="cabinet-form trainer-edit-form" onSubmit={saveProfile}>
          <div className="trainer-edit-scroll">
            <CabinetSteps steps={cardSteps} current={currentCardStep} marked={filledSteps} onChange={goCardStep} />
            {cardFields("full", { leading: staffStatus, stepped: true })}
            <CabinetStepNav
              onBack={cardStepIndex > 0 ? () => goCardStep(stepShift(cardSteps, currentCardStep, -1)) : undefined}
              onNext={
                cardStepIndex < cardSteps.length - 1
                  ? () => goCardStep(stepShift(cardSteps, currentCardStep, 1))
                  : undefined
              }
              nextLabel="Далее"
            />
            {saveNote}
          </div>
          {saveActions}
        </form>
      ) : null}
      {tab === "logins" ? scrollTab(
        detail.logins.length === 0 ? (
          <p className="cabinet-empty">
            {facts.linked ? "Входов пока нет." : "Аккаунт не привязан, поэтому входов нет. Карточка создана отдельно от регистрации."}
          </p>
        ) : (
          <>
          <div className="cabinet-table-wrap">
            <table className="cabinet-table cabinet-table--club">
              <thead>
                <tr>
                  <th>Когда</th>
                  <th className="is-status">Статус</th>
                  <th>IP</th>
                  <th>Устройство</th>
                </tr>
              </thead>
              <tbody>
                {logins.rows.map((login) => (
                  <tr key={login.id}>
                    <td data-label="Когда">{formatWhen(login.createdAt)}</td>
                    <td data-label="Статус" className="is-status"><SessionStatusMark active={login.active} /></td>
                    <td data-label="IP">{login.ip}</td>
                    <td data-label="Устройство">{login.userAgent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePager page={logins.page} pages={logins.pages} total={logins.total} from={logins.from} to={logins.to} onPage={logins.setPage} />
          </>
        )
      ) : null}
      {tab === "logs" ? scrollTab(
        detail.logs.length === 0 ? (
          <p className="cabinet-empty">Событий пока нет.</p>
        ) : (
          <>
          <div className="cabinet-table-wrap">
            <table className="cabinet-table cabinet-table--club">
              <thead>
                <tr>
                  <th>Когда</th>
                  <th>Событие</th>
                  <th>Подробности</th>
                </tr>
              </thead>
              <tbody>
                {logs.rows.map((entry, index) => (
                  <tr key={`${entry.at}-${entry.title}-${index}`}>
                    <td data-label="Когда">{formatWhen(entry.at)}</td>
                    <td data-label="Событие">{entry.title}</td>
                    <td data-label="Подробности">{entry.detail || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePager page={logs.page} pages={logs.pages} total={logs.total} from={logs.from} to={logs.to} onPage={logs.setPage} />
          </>
        )
      ) : null}
      {tab === "history" ? scrollTab(
        detail.history.length === 0 ? (
          <p className="cabinet-empty">Изменений пока нет.</p>
        ) : (
          <div className="trainer-history">
            {detail.history.map((item, index) => (
              <details key={item.id} className="trainer-history__item" open={index === 0}>
                <summary>
                  <span className="trainer-history__when">{formatWhen(item.at)}</span>
                  <span>{item.actor}</span>
                  <span className="trainer-history__meta">{item.sourceLabel}</span>
                </summary>
                <div className="trainer-history__body">
                  {item.note ? <p className="trainer-history__note">{item.note}</p> : null}
                  {item.changes.map((change) => (
                    <div key={change.key} className="trainer-history__change">
                      <p className="trainer-history__label">{change.label}</p>
                      {change.before ? (
                        <p className={change.long ? "trainer-history__before is-long" : "trainer-history__before"}>
                          <span>Было</span>
                          {change.before}
                        </p>
                      ) : null}
                      <p className={change.long ? "trainer-history__after is-long" : "trainer-history__after"}>
                        <span>Стало</span>
                        {change.after || "—"}
                      </p>
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </div>
        )
      ) : null}
      {tab === "facts" ? scrollTab(
        <dl className="cabinet-facts">
          <div><dt>Привязка</dt><dd>{facts.linked ? facts.claimStatus : "Аккаунт не привязан"}</dd></div>
          <div><dt>Откуда карточка</dt><dd>{facts.createdSource}</dd></div>
          <div><dt>Instagram</dt><dd>{facts.instagramHandle || "—"}</dd></div>
          <div><dt>Telegram</dt><dd>{facts.telegram || "—"}</dd></div>
          <div><dt>Threads</dt><dd>{facts.threads || "—"}</dd></div>
          <div><dt>Почта в карточке</dt><dd>{displayAccountLogin(facts.email, facts.accountPhone) || "—"}</dd></div>
          <div><dt>Создана</dt><dd>{formatWhen(facts.createdAt)}</dd></div>
          <div><dt>Изменена</dt><dd>{formatWhen(facts.updatedAt)}</dd></div>
          <div><dt>Забрана</dt><dd>{formatWhen(facts.claimedAt)}</dd></div>
          <div><dt>Оферта</dt><dd>{facts.offerAcceptedAt ? `принята ${formatWhen(facts.offerAcceptedAt)}, редакция ${facts.offerVersion || "—"}` : "не принята"}</dd></div>
          <div><dt>Обработка данных</dt><dd>{facts.privacyAcceptedAt ? `согласие ${formatWhen(facts.privacyAcceptedAt)}` : "нет согласия"}</dd></div>
          <div><dt>Аудитория</dt><dd>{facts.audiences || "—"}</dd></div>
          <div><dt>Формат занятий</dt><dd>{facts.formats || "—"}</dd></div>
          <div><dt>Текст из источника</dt><dd>{facts.sourceBio || "—"}</dd></div>
          <div>
            <dt>Закреплённые посты</dt>
            <dd>
              {facts.pinnedPosts.length === 0 ? "—" : facts.pinnedPosts.map((post) => (
                <span key={post.url}>{post.caption || post.url}</span>
              ))}
            </dd>
          </div>
          {facts.linked ? (
            <>
              <div>
                <dt>Имя аккаунта</dt>
                <dd>
                  {facts.accountFirstName || facts.accountLastName ? (
                    <TrainerName firstName={facts.accountFirstName} lastName={facts.accountLastName} empty="—" />
                  ) : "—"}
                </dd>
              </div>
              <div><dt>Почта</dt><dd>{displayAccountLogin(facts.accountEmail, facts.accountPhone) || "—"}</dd></div>
              <div><dt>Телефон аккаунта</dt><dd>{facts.accountPhone || "—"}</dd></div>
              <div><dt>Роли</dt><dd>{facts.accountRoles.split(", ").filter(Boolean).map((role) => ROLE_LABELS[role as UserRole] ?? role).join(", ") || "—"}</dd></div>
              <div><dt>Статус аккаунта</dt><dd>{facts.accountStatus}</dd></div>
              <div><dt>Последний вход</dt><dd>{formatWhen(facts.lastLoginAt)}</dd></div>
            </>
          ) : null}
        </dl>
      ) : null}
    </article>
    {onDismiss || tab !== "profile" ? null : pageProfile}
    </>
  );
}
