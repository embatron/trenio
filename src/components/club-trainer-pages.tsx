import { useEffect, useMemo, useRef, useState } from "react";

import { Link, useRouter } from "@tanstack/react-router";

import { AccountSeal } from "@/components/account-seal";
import { CabinetMark, CabinetModal, CabinetNotice } from "@/components/cabinet";
import { CabinetColHead, CabinetStatValue, CabinetTip } from "@/components/cabinet-col-head";
import { TrainerStatusMark } from "@/components/club-status-mark";
import { TrainerName } from "@/components/trainer-name";
import { CabinetStepNav } from "@/components/cabinet-steps";
import { ClubOwnedTrainerForm } from "@/components/club-owned-trainer-form";
import { ClubTrainerBind } from "@/components/club-trainer-bind";
import { ClubTrainerFace, ClubTrainerLayout, ClubTrainerSortGrid } from "@/components/club-trainer-sort";
import { DialogCloseButton } from "@/components/dialog-close";
import { TrainerPageDialog } from "@/components/trainer-page-dialog";
import { UserAvatar } from "@/components/user-avatar";
import { authErrorMessage } from "@/lib/auth/errors";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import { OWN_PROFILE_STATUSES, type OwnProfileStatus } from "@/lib/catalog/trainer-own";
import {
  deleteClubTrainerFn,
  duplicateClubTrainerFn,
  restoreClubTrainerFn,
  setClubTrainerStatusFn,
  type ClubOwnedTrainer,
  type ClubTrainerDraft,
} from "@/lib/clubs/owned-trainers";
import {
  listPinnableClubTrainersFn,
  pinClubTrainerFn,
  removeClubTrainerFn,
  reorderClubTrainersFn,
  setClubTrainerHallActivityFn,
  type ClubTrainerCard,
} from "@/lib/clubs/trainers";
import { CLUB_ENTITY } from "@/lib/clubs/entity";
import type { ClubTableStats } from "@/lib/clubs/pulse";
import {
  nextTableStatSort,
  sortByTableStat,
  TABLE_STAT_HEADS,
  type TableStatKey,
  type TableStatSort,
} from "@/lib/clubs/table-sort";

type Home = "me" | "admin";

const STATUS_LABEL: Record<string, string> = {
  draft: "Не опубликована",
  published: "Опубликована",
  hidden: "Скрыта",
  archived: "Снята с публикации",
  declined: "Не опубликована",
  pending: "Ждём ответа тренера",
  deleted: "Удалена",
};

const PAGE_MODE_LABEL: Record<OwnProfileStatus, string> = {
  published: "Опубликована",
  hidden: "Скрыта",
  archived: "Снята с публикации",
};

function rosterTrainerName(trainer: ClubOwnedTrainer) {
  const given = trainer.firstName?.trim() || "";
  const family = trainer.lastName?.trim() || "";
  return (
    <TrainerName
      firstName={given || trainer.name}
      lastName={given ? family : ""}
      mark={<AccountSeal trusted={trainer.trusted === true} tip />}
      hint={false}
    />
  );
}

function affiliationLabel(kind: ClubOwnedTrainer["kind"]) {
  const id = kind === "independent" ? "independent" : "club";
  return CLUB_ENTITY.trainerAffiliation.values.find((item) => item.id === id)?.label ?? "";
}

function trainersTo(home: Home) {
  return home === "admin" ? "/admin/clubs/$slug/trainers" : "/me/clubs/$slug/trainers";
}

function newTo(home: Home) {
  return home === "admin" ? "/admin/clubs/$slug/trainers/new" : "/me/clubs/$slug/trainers/new";
}

function trainerStatOf(stats: ClubTableStats[] | undefined, slug: string) {
  return stats?.find((row) => row.slug === slug) ?? { slug, shows: 0, visits: 0, clicks: 0, bookings: 0 };
}

function trainerHasStats(trainer: ClubOwnedTrainer) {
  return trainer.status !== "deleted" && trainer.status !== "pending" && trainer.linkStatus !== "pending";
}

export function ClubOwnedTrainerTable({
  home,
  clubSlug,
  rows,
  showClub = false,
  stats,
}: {
  home: Home;
  clubSlug?: string;
  rows: ClubOwnedTrainer[];
  showClub?: boolean;
  stats?: ClubTableStats[];
}) {
  const router = useRouter();
  const removeTrainer = useAuthServerFn(removeClubTrainerFn);
  const copyTrainer = useAuthServerFn(duplicateClubTrainerFn);
  const [preview, setPreview] = useState<ClubOwnedTrainer | null>(null);
  const [ask, setAsk] = useState<ClubOwnedTrainer | null>(null);
  const [copyAsk, setCopyAsk] = useState<ClubOwnedTrainer | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ title: string; message: string } | null>(null);
  const [sort, setSort] = useState<TableStatSort>(null);
  const showStats = home === "me" && Boolean(stats);
  const ordered = useMemo(
    () =>
      sortByTableStat(
        rows,
        (trainer) => (showStats && trainerHasStats(trainer) ? trainerStatOf(stats, trainer.slug) : null),
        sort,
      ),
    [rows, showStats, stats, sort],
  );
  if (rows.length === 0) return null;

  function sortBy(key: TableStatKey) {
    setSort((current) => nextTableStatSort(current, key));
  }

  async function unlink(trainer: ClubOwnedTrainer) {
    const hall = clubSlug || trainer.clubSlug;
    setPending(true);
    try {
      await removeTrainer({ data: { slug: hall, trainerSlug: trainer.slug } });
      setAsk(null);
      await router.invalidate();
    } catch (error) {
      setAsk(null);
      setNotice({ title: "Не удалось убрать", message: authErrorMessage(error) });
    } finally {
      setPending(false);
    }
  }

  async function copy(trainer: ClubOwnedTrainer) {
    setPending(true);
    try {
      await copyTrainer({ data: { slug: trainer.slug } });
      setCopyAsk(null);
      await router.invalidate();
      setNotice({
        title: "Тренер скопирован",
        message: "Черновик стоит в списке. Карточка, фото и контакты те же.",
      });
    } catch (error) {
      setCopyAsk(null);
      setNotice({ title: "Не удалось скопировать", message: authErrorMessage(error) });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="cabinet-table-wrap">
      {showStats ? <p className="cabinet-note">Цифры за неделю.</p> : null}
      <table className="cabinet-table cabinet-table--club cabinet-table--roster">
        <thead>
          <tr>
            <th className="is-person">Тренер</th>
            <th className="is-kind">Тип</th>
            {showClub ? <th className="is-club">Клубы</th> : null}
            <th className="is-status">Статус</th>
            {showStats
              ? TABLE_STAT_HEADS.map((head) => (
                  <th
                    key={head.key}
                    className="is-stat"
                    aria-sort={sort?.key === head.key ? (sort.dir === "desc" ? "descending" : "ascending") : "none"}
                  >
                    <CabinetColHead label={head.label} icon={head.icon} sortKey={head.key} sort={sort} onSort={sortBy} />
                  </th>
                ))
              : null}
            <th>Действия</th>
          </tr>
        </thead>
        <tbody>
          {ordered.map((trainer) => {
            const rowStats = trainerStatOf(stats, trainer.slug);
            const canStats = showStats && trainerHasStats(trainer);
            return (
            <tr key={trainer.slug}>
              <td data-label="Тренер" className="is-person">
                <div className="cabinet-person">
                  <UserAvatar name={trainer.name} src={trainer.photo} size={44} />
                  <div className="cabinet-person__text">
                    {trainer.status === "deleted" ? (
                      <strong>{rosterTrainerName(trainer)}</strong>
                    ) : (
                      <button
                        type="button"
                        className="cabinet-id__line cabinet-tip"
                        aria-label="Открыть карточку"
                        onClick={() => setPreview(trainer)}
                      >
                        <strong>{rosterTrainerName(trainer)}</strong>
                        <CabinetTip label="Открыть карточку" />
                      </button>
                    )}
                  </div>
                </div>
              </td>
              <td data-label="Тип" className="is-kind">
                <span className={`cabinet-kind cabinet-kind--${trainer.kind === "independent" ? "independent" : "club"}`}>
                  {affiliationLabel(trainer.kind)}
                </span>
              </td>
              {showClub ? (
                <td data-label="Клубы" className="is-club">
                  <ul className="cabinet-club-list">
                    {(trainer.clubNames?.length ? trainer.clubNames : [trainer.clubName]).filter(Boolean).map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </td>
              ) : null}
              <td data-label="Статус" className="is-status">
                <TrainerStatusMark
                  status={trainer.status}
                  label={STATUS_LABEL[trainer.status] ?? "Не опубликована"}
                />
              </td>
              {showStats
                ? TABLE_STAT_HEADS.map((head) => (
                    <td
                      key={head.key}
                      data-label={head.label}
                      className="is-stat is-sort"
                      onClick={() => sortBy(head.key)}
                    >
                      <CabinetStatValue icon={head.icon} value={canStats ? rowStats[head.key] : "—"} />
                    </td>
                  ))
                : null}
              <td data-label="Действия">
                <div className="cabinet-actions">
                  {trainer.status === "deleted" && home === "admin" ? (
                    <ClubTrainerRestore slug={trainer.slug} />
                  ) : trainer.status === "deleted" ? null : (
                    <>
                      {trainer.kind === "independent" ? null : home === "admin" ? (
                        <Link
                          className="cabinet-icon-btn cabinet-tip"
                          to="/admin/clubs/$slug/trainers/$trainerSlug"
                          params={{ slug: clubSlug || trainer.clubSlug, trainerSlug: trainer.slug }}
                          aria-label="Редактировать"
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M12 20h8" />
                            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z" />
                          </svg>
                          <CabinetTip label="Редактировать" />
                        </Link>
                      ) : (
                        <Link
                          className="cabinet-icon-btn cabinet-tip"
                          to="/me/trainers/$slug"
                          params={{ slug: trainer.slug }}
                          aria-label="Редактировать"
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M12 20h8" />
                            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z" />
                          </svg>
                          <CabinetTip label="Редактировать" />
                        </Link>
                      )}
                      <button
                        type="button"
                        className="cabinet-icon-btn cabinet-tip"
                        aria-label="Просмотр"
                        onClick={() => setPreview(trainer)}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                        <CabinetTip label="Просмотр" />
                      </button>
                      {canStats ? (
                        <Link
                          className="cabinet-icon-btn cabinet-tip"
                          to="/me/trainers/$slug/stats"
                          params={{ slug: trainer.slug }}
                          aria-label="Статистика"
                        >
                          <CabinetMark icon="stats" />
                          <CabinetTip label="Статистика" />
                        </Link>
                      ) : null}
                      {trainer.kind === "independent" ? null : (
                        <button
                          type="button"
                          className="cabinet-icon-btn cabinet-tip"
                          aria-label="Скопировать"
                          disabled={pending}
                          onClick={() => setCopyAsk(trainer)}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <rect x="8" y="8" width="12" height="12" rx="2" />
                            <path d="M4 16V6a2 2 0 0 1 2-2h10" />
                          </svg>
                          <CabinetTip label="Скопировать" />
                        </button>
                      )}
                      {clubSlug ? (
                        <button
                          type="button"
                          className="cabinet-icon-btn cabinet-tip"
                          aria-label="Убрать"
                          onClick={() => setAsk(trainer)}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M4 7h16" />
                            <path d="M9 7V5h6v2" />
                            <path d="M7 7l1 13h8l1-13" />
                          </svg>
                          <CabinetTip label="Убрать" />
                        </button>
                      ) : null}
                    </>
                  )}
                </div>
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
      {preview ? (
        <TrainerPageDialog
          slug={preview.slug}
          name={preview.name}
          onClose={() => setPreview(null)}
          onTrainer={(slug) => {
            const next = rows.find((row) => row.slug === slug);
            setPreview(next ?? { ...preview, slug, name: "" });
          }}
        />
      ) : null}
      {ask ? (
        <CabinetModal onClick={() => (pending ? undefined : setAsk(null))}>
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="club-unlink-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton disabled={pending} onClick={() => setAsk(null)} />
            <h2 id="club-unlink-title">Убрать тренера</h2>
            <p>
              «{ask.name}» больше не будет указан на странице этого клуба. Привязка к аккаунту клуба останется.
            </p>
            <div className="cabinet-actions">
              <button type="button" className="cabinet-form__submit" disabled={pending} onClick={() => void unlink(ask)}>
                {pending ? "Убираем…" : "Убрать"}
              </button>
              <button type="button" className="cabinet-form__ghost" disabled={pending} onClick={() => setAsk(null)}>
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
      {copyAsk ? (
        <CabinetModal onClick={() => (pending ? undefined : setCopyAsk(null))}>
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="club-trainer-copy-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton disabled={pending} onClick={() => setCopyAsk(null)} />
            <h2 id="club-trainer-copy-title">Скопировать тренера</h2>
            <p>
              «{copyAsk.name}» станет черновиком. Карточка, фото и контакты останутся теми же.
            </p>
            <div className="cabinet-actions">
              <button type="button" className="cabinet-form__submit" disabled={pending} onClick={() => void copy(copyAsk)}>
                {pending ? "Копирование…" : "Скопировать"}
              </button>
              <button type="button" className="cabinet-form__ghost" disabled={pending} onClick={() => setCopyAsk(null)}>
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
      {notice ? <CabinetNotice title={notice.title} message={notice.message} onClose={() => setNotice(null)} /> : null}
    </div>
  );
}

function ClubTrainerCreateChoice({
  home,
  clubSlug,
  clubs,
  bindClubs,
  back,
}: {
  home: Home;
  clubSlug: string;
  clubs: Array<{ slug: string; name: string }>;
  bindClubs?: Array<{ slug: string; name: string }>;
  back: { to: "/me/trainers" } | { to: "/me/clubs/$slug/trainers" | "/admin/clubs/$slug/trainers"; slug: string };
}) {
  const [mode, setMode] = useState<"card" | "bind" | null>(null);
  return (
    <section className="cabinet-card">
      {back.to === "/me/trainers" ? (
        <Link className="club-editor-back" to="/me/trainers">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 6 9 12l6 6" />
          </svg>
          Все тренеры
        </Link>
      ) : (
        <Link className="club-editor-back" to={back.to} params={{ slug: back.slug }}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 6 9 12l6 6" />
          </svg>
          Все тренеры
        </Link>
      )}
      <h2>Новый тренер</h2>
      {mode ? null : (
        <div className="club-trainer-choice">
          <h3>Как вы планируете создать тренера?</h3>
          <div className="club-trainer-choice__grid">
            <button type="button" className="club-trainer-choice__option" onClick={() => setMode("bind")}>
              <strong>Он уже есть на сайте</strong>
              <span>Привязать</span>
            </button>
            <button type="button" className="club-trainer-choice__option" onClick={() => setMode("card")}>
              <strong>Его нет на сайте</strong>
              <span>Добавить нового тренера</span>
            </button>
          </div>
        </div>
      )}
      {mode === "card" ? <ClubOwnedTrainerForm home={home} clubs={clubs} onFirstBack={() => setMode(null)} /> : null}
      {mode === "bind" ? (
        clubSlug ? (
          <div className="club-trainer-add__bind">
            <ClubTrainerBind clubSlug={clubSlug} clubs={bindClubs ?? clubs} home={home} />
            <CabinetStepNav onBack={() => setMode(null)} />
          </div>
        ) : (
          <>
            <p className="cabinet-empty">Сначала добавьте клуб.</p>
            <CabinetStepNav onBack={() => setMode(null)} />
          </>
        )
      ) : null}
    </section>
  );
}

export function ClubTrainerCreatePage({
  home,
  slug,
  name,
}: {
  home: Home;
  slug: string;
  name: string;
}) {
  return (
    <ClubTrainerCreateChoice
      home={home}
      clubSlug={slug}
      clubs={[{ slug, name }]}
      back={{ to: trainersTo(home), slug }}
    />
  );
}

export function ClubAccountTrainerCreatePage({
  clubSlug,
  clubs,
}: {
  clubSlug: string;
  clubs: Array<{ slug: string; name: string }>;
}) {
  return (
    <ClubTrainerCreateChoice
      home="me"
      clubSlug={clubSlug}
      clubs={[]}
      bindClubs={clubs}
      back={{ to: "/me/trainers" }}
    />
  );
}

export function ClubTrainerEditPage({
  home,
  trainer,
}: {
  home: Home;
  trainer: ClubTrainerDraft;
}) {
  return (
    <section className="cabinet-card">
      <h2>
        {trainer.firstName} {trainer.lastName}
      </h2>
      <ClubOwnedTrainerForm
        home={home}
        clubs={[{ slug: trainer.clubSlug, name: trainer.clubName }]}
        draft={trainer}
        besideSave={<ClubTrainerDelete home={home} trainer={trainer} />}
        publish={<ClubTrainerPageStatus trainer={trainer} />}
      />
    </section>
  );
}

function ClubTrainerPageStatus({ trainer }: { trainer: ClubTrainerDraft }) {
  const router = useRouter();
  const saveStatus = useAuthServerFn(setClubTrainerStatusFn);
  const chosen = trainer.status;
  const [pending, setPending] = useState(false);
  const [asked, setAsked] = useState<OwnProfileStatus | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!asked) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) setAsked(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [asked, pending]);
  function ask(next: OwnProfileStatus) {
    if (pending || next === chosen) return;
    setAsked(next);
  }
  function apply() {
    if (!asked || pending) return;
    const next = asked;
    setPending(true);
    setError("");
    void saveStatus({ data: { slug: trainer.slug, status: next } })
      .then(() => {
        setAsked(null);
        return router.invalidate();
      })
      .catch((err: unknown) => setError(authErrorMessage(err) || "Не удалось сменить статус страницы."))
      .finally(() => setPending(false));
  }
  return (
    <div className="cabinet-page-status-block" id="trainer-page-status">
      <div className="cabinet-page-status">
        <h2>Публикация</h2>
        <span className={`cabinet-status cabinet-status--${chosen}`}>{STATUS_LABEL[chosen] ?? "Не опубликована"}</span>
      </div>
      <fieldset className="publish-pick" disabled={pending}>
        <legend>Статус страницы</legend>
        <div className="publish-pick__row" role="group" aria-label="Статус страницы">
          {OWN_PROFILE_STATUSES.map((mode) => {
            const on = chosen === mode;
            return (
              <label key={mode} className={`publish-pick__option is-${mode}${on ? " is-on" : ""}`}>
                <input type="checkbox" checked={on} onChange={() => ask(mode)} />
                <span className="publish-pick__box" aria-hidden="true" />
                <span>{PAGE_MODE_LABEL[mode]}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {!trainer.canPublish ? (
        <p className="cabinet-note">Чтобы опубликовать, подтвердите почту или телефон клуба.</p>
      ) : null}
      {asked ? (
        <CabinetModal onClick={() => { if (!pending) setAsked(null); }}>
          <div className="cabinet-modal__card" role="dialog" aria-modal="true" aria-labelledby="club-page-status-title" onClick={(event) => event.stopPropagation()}>
            <DialogCloseButton disabled={pending} onClick={() => setAsked(null)} />
            <h2 id="club-page-status-title">Сохранить статус?</h2>
            <p>
              {`Страница станет «${PAGE_MODE_LABEL[asked]}». В каталоге она ${asked === "published" ? "будет видна" : "не будет видна"}.`}
            </p>
            <div className="cabinet-modal__actions">
              <button type="button" className="cabinet-form__submit" onClick={apply} disabled={pending}>
                {pending ? "Сохранение…" : "Сохранить"}
              </button>
              <button type="button" className="cabinet-form__ghost" onClick={() => setAsked(null)} disabled={pending}>
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
      {error ? <CabinetNotice title="Не получилось" message={error} onClose={() => setError("")} /> : null}
    </div>
  );
}

function ClubTrainerDelete({ home, trainer }: { home: Home; trainer: ClubTrainerDraft }) {
  const router = useRouter();
  const remove = useAuthServerFn(deleteClubTrainerFn);
  const [pending, setPending] = useState(false);
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState("");
  function apply() {
    if (pending) return;
    setPending(true);
    setError("");
    void remove({ data: { slug: trainer.slug } })
      .then(async () => {
        setAsked(false);
        if (home === "admin") {
          await router.navigate({ to: "/admin/clubs/$slug/trainers", params: { slug: trainer.clubSlug } });
          return;
        }
        await router.navigate({ to: "/me/trainers" });
      })
      .catch((err: unknown) => setError(authErrorMessage(err) || "Не удалось удалить карточку."))
      .finally(() => setPending(false));
  }
  return (
    <>
      <button type="button" className="cabinet-form__ghost club-trainer-delete" onClick={() => setAsked(true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 7h16" />
          <path d="M10 7V5h4v2" />
          <path d="M6 7l1 13h10l1-13" />
          <path d="M10 11v6M14 11v6" />
        </svg>
        Удалить тренера
      </button>
      {asked ? (
        <CabinetModal onClick={() => { if (!pending) setAsked(false); }}>
          <div className="cabinet-modal__card" role="dialog" aria-modal="true" aria-labelledby="club-trainer-delete-title" onClick={(event) => event.stopPropagation()}>
            <DialogCloseButton disabled={pending} onClick={() => setAsked(false)} />
            <h2 id="club-trainer-delete-title">Удалить тренера?</h2>
            <p>
              {home === "admin"
                ? "Карточка исчезнет со страницы клуба. В списке сотрудника она останется 6 месяцев, потом данные стираются."
                : "Карточка исчезнет со страницы клуба и из списка тренеров."}
            </p>
            <div className="cabinet-modal__actions">
              <button type="button" className="cabinet-form__submit" onClick={apply} disabled={pending}>
                {pending ? "Удаление…" : "Удалить"}
              </button>
              <button type="button" className="cabinet-form__ghost" onClick={() => setAsked(false)} disabled={pending}>
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
      {error ? <CabinetNotice title="Не получилось" message={error} onClose={() => setError("")} /> : null}
    </>
  );
}

function ClubTrainerRestore({ slug }: { slug: string }) {
  const router = useRouter();
  const restore = useAuthServerFn(restoreClubTrainerFn);
  const [pending, setPending] = useState(false);
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState("");
  function apply() {
    if (pending) return;
    setPending(true);
    setError("");
    void restore({ data: { slug } })
      .then(async () => {
        setAsked(false);
        await router.invalidate();
      })
      .catch((err: unknown) => setError(authErrorMessage(err) || "Не удалось вернуть карточку."))
      .finally(() => setPending(false));
  }
  return (
    <>
      <button type="button" className="cabinet-form__ghost" disabled={pending} onClick={() => setAsked(true)}>
        Вернуть
      </button>
      {asked ? (
        <CabinetModal onClick={() => { if (!pending) setAsked(false); }}>
          <div className="cabinet-modal__card" role="dialog" aria-modal="true" aria-labelledby="club-trainer-restore-title" onClick={(event) => event.stopPropagation()}>
            <DialogCloseButton disabled={pending} onClick={() => setAsked(false)} />
            <h2 id="club-trainer-restore-title">Вернуть карточку?</h2>
            <p>Карточка снова появится в кабинете. На сайте она будет в том же режиме, что до удаления.</p>
            <div className="cabinet-modal__actions">
              <button type="button" className="cabinet-form__submit" onClick={apply} disabled={pending}>
                {pending ? "Возврат…" : "Вернуть"}
              </button>
              <button type="button" className="cabinet-form__ghost" onClick={() => setAsked(false)} disabled={pending}>
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
      {error ? <CabinetNotice title="Не получилось" message={error} onClose={() => setError("")} /> : null}
    </>
  );
}

export function ClubTrainerAddLink({
  home,
  slug,
  label = "Добавить тренера",
  compact = false,
}: {
  home: Home;
  slug: string;
  label?: string;
  compact?: boolean;
}) {
  const link = (
    <Link className={compact ? "cabinet-form__submit" : "cabinet-form__cta"} to={newTo(home)} params={{ slug }}>
      {label}
    </Link>
  );
  if (compact) return link;
  return (
    <div className="cabinet-form__actions">
      {link}
    </div>
  );
}

export function ClubTrainerTags({
  slug,
  trainers,
  canEdit,
  onReorder,
}: {
  slug: string;
  home: Home;
  trainers: ClubTrainerCard[];
  canEdit: boolean;
  staff: boolean;
  onReorder: (trainers: ClubTrainerCard[]) => void;
}) {
  const reorder = useAuthServerFn(reorderClubTrainersFn);
  const saveStatus = useAuthServerFn(setClubTrainerStatusFn);
  const saveHallActivity = useAuthServerFn(setClubTrainerHallActivityFn);
  const loadPinnable = useAuthServerFn(listPinnableClubTrainersFn);
  const pinTrainer = useAuthServerFn(pinClubTrainerFn);
  const removeTrainer = useAuthServerFn(removeClubTrainerFn);
  const router = useRouter();
  const savedOrder = useRef(trainers);
  const [note, setNote] = useState("");
  const [pinOpen, setPinOpen] = useState(false);
  const [pinnable, setPinnable] = useState<ClubTrainerCard[]>([]);
  const [ask, setAsk] = useState<ClubTrainerCard | null>(null);
  const [busy, setBusy] = useState("");
  const [layout, setLayout] = useState<"tiles" | "rows">("tiles");

  useEffect(() => {
    const current = trainers.map((row) => row.slug).join();
    const saved = savedOrder.current.map((row) => row.slug).join();
    if (current === saved || trainers.length !== savedOrder.current.length) {
      savedOrder.current = trainers;
    }
  }, [trainers]);

  function toggleActivity(trainer: ClubTrainerCard) {
    if (!canEdit || busy || trainer.linkStatus === "pending") return;
    const previous = trainers;
    setBusy(trainer.slug);
    setNote("");
    if (trainer.createdSource !== "branch_created") {
      const active = trainer.linkStatus !== "active";
      onReorder(
        trainers.map((row) =>
          row.slug === trainer.slug ? { ...row, linkStatus: active ? "active" : "inactive" } : row,
        ),
      );
      void saveHallActivity({ data: { slug, trainerSlug: trainer.slug, active } })
        .catch((error: unknown) => {
          onReorder(previous);
          setNote(authErrorMessage(error) || "Не удалось сменить активность тренера.");
        })
        .finally(() => setBusy(""));
      return;
    }
    const next = trainer.status === "published" ? "hidden" : "published";
    onReorder(trainers.map((row) => (row.slug === trainer.slug ? { ...row, status: next } : row)));
    void saveStatus({ data: { slug: trainer.slug, status: next } })
      .catch((error: unknown) => {
        onReorder(previous);
        setNote(authErrorMessage(error) || "Не удалось сменить активность тренера.");
      })
      .finally(() => setBusy(""));
  }

  function saveOrder(next: ClubTrainerCard[]) {
    const previous = savedOrder.current;
    onReorder(next);
    void reorder({ data: { slug, slugs: next.map((row) => row.slug) } })
      .then(() => {
        savedOrder.current = next;
        setNote("");
      })
      .catch((error: unknown) => {
        onReorder(previous);
        setNote(authErrorMessage(error));
      });
  }

  const plus = canEdit ? (
    <li className="club-trainer-cards__add">
      <button
        type="button"
        className="club-trainer-cards__plus"
        aria-label="Добавить тренера"
        onClick={() => {
          setPinOpen(true);
          void loadPinnable({ data: { slug } })
            .then(setPinnable)
            .catch((error: unknown) => setNote(authErrorMessage(error)));
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </li>
  ) : null;

  if (trainers.length === 0 && !canEdit) {
    return <p className="club-trainer-cards__empty">Тренеров пока нет.</p>;
  }

  return (
    <>
      <ClubTrainerLayout layout={layout} onChange={setLayout} />
      <ClubTrainerSortGrid
        trainers={trainers}
        canDrag={canEdit && trainers.length > 1}
        layout={layout}
        onReorder={onReorder}
        onDrop={saveOrder}
        add={plus}
        renderCard={(trainer) => {
          const face = (
            <ClubTrainerFace
              trainer={trainer}
              drag={canEdit && trainers.length > 1}
              compact={layout === "rows"}
              onToggle={canEdit ? () => toggleActivity(trainer) : undefined}
            />
          );
          const card = canEdit ? (
            <button
              type="button"
              draggable={false}
              aria-pressed={
                trainer.linkStatus === "pending"
                  ? false
                  : trainer.createdSource === "branch_created"
                    ? trainer.status === "published"
                    : trainer.linkStatus === "active"
              }
              aria-label={
                trainer.linkStatus === "pending"
                  ? `${trainer.name}, ждём ответа`
                  : trainer.createdSource === "branch_created"
                    ? trainer.status === "published"
                      ? `Скрыть ${trainer.name}`
                      : `Показать ${trainer.name}`
                    : trainer.linkStatus === "active"
                      ? `Выключить ${trainer.name}`
                      : `Включить ${trainer.name}`
              }
              onClick={() => toggleActivity(trainer)}
            >
              {face}
            </button>
          ) : (
            <span>{face}</span>
          );
          return (
            <>
              {card}
              {canEdit ? (
                <button
                  type="button"
                  className="club-trainer-cards__remove"
                  aria-label={`Убрать ${trainer.name}`}
                  title="Убрать"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => setAsk(trainer)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 7h16" />
                    <path d="M9 7V5h6v2" />
                    <path d="M7 7l1 13h8l1-13" />
                  </svg>
                </button>
              ) : null}
            </>
          );
        }}
      />
      {note ? (
        <p className="cabinet-form__error" role="alert">
          {note}
        </p>
      ) : null}
      {pinOpen ? (
        <CabinetModal onClick={() => setPinOpen(false)}>
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="club-pin-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton onClick={() => setPinOpen(false)} />
            <h2 id="club-pin-title">Добавить тренера</h2>
            {pinnable.length === 0 ? (
              <p className="cabinet-empty">На эту страницу можно поставить тренера, который уже есть у клуба.</p>
            ) : (
              <>
                <p>Выберите тренера, который уже есть у клуба и ещё не стоит на этой странице.</p>
                <ul className="entity-menu">
                  {pinnable.map((trainer) => (
                    <li key={trainer.slug}>
                      <button
                        type="button"
                        disabled={busy === trainer.slug}
                        onClick={() => {
                          setBusy(trainer.slug);
                          setNote("");
                          void pinTrainer({ data: { slug, trainerSlug: trainer.slug } })
                            .then(async () => {
                              setPinOpen(false);
                              await router.invalidate();
                            })
                            .catch((error: unknown) => setNote(authErrorMessage(error)))
                            .finally(() => setBusy(""));
                        }}
                      >
                        <UserAvatar name={trainer.name} src={trainer.avatarPath} size={36} />
                        <span>{trainer.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {note ? (
              <p className="cabinet-form__error" role="alert">
                {note}
              </p>
            ) : null}
          </div>
        </CabinetModal>
      ) : null}
      {ask ? (
        <CabinetModal onClick={() => (busy ? undefined : setAsk(null))}>
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="club-hall-unlink-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton disabled={Boolean(busy)} onClick={() => setAsk(null)} />
            <h2 id="club-hall-unlink-title">Убрать тренера</h2>
            <p>
              «{ask.name}» больше не будет указан на странице этого клуба. Привязка к аккаунту клуба останется.
            </p>
            <div className="cabinet-actions">
              <button
                type="button"
                className="cabinet-form__submit"
                disabled={Boolean(busy)}
                onClick={() => {
                  setBusy(ask.slug);
                  void removeTrainer({ data: { slug, trainerSlug: ask.slug } })
                    .then(async () => {
                      setAsk(null);
                      await router.invalidate();
                    })
                    .catch((error: unknown) => {
                      setAsk(null);
                      setNote(authErrorMessage(error) || "Не удалось убрать тренера.");
                    })
                    .finally(() => setBusy(""));
                }}
              >
                {busy ? "Убираем…" : "Убрать"}
              </button>
              <button type="button" className="cabinet-form__ghost" disabled={Boolean(busy)} onClick={() => setAsk(null)}>
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
    </>
  );
}
