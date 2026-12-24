import { and, desc, eq, inArray, like, or } from "drizzle-orm";

import { getDb } from "@/db";
import {
  appLogs,
  catalogProfiles,
  clubBranches,
  clubRevisions,
  clubSlugAliases,
  contactPoints,
  trainerBranchLinks,
  trainerProfiles,
  users,
} from "@/db/schema";
import { reviewPlainText } from "@/lib/catalog/review-html";
import { logCaught, writeLog } from "@/lib/log/logger";
import { clubAccountUntilByProfileIds } from "./account-plan.server";
import { clubCabinetStatus } from "./model";
import {
  CLUB_REVISION_KEEP,
  type ClubActionView,
  type ClubRevisionChange,
  type ClubRevisionView,
} from "./revision-view";
import {
  clubGalleryPhotos,
  clubGroups,
  clubPasses,
  clubQuestions,
} from "./rules";

export { CLUB_REVISION_KEEP };
export type { ClubActionView, ClubRevisionChange, ClubRevisionView };

export const CLUB_REVISION_SOURCES = ["admin", "cabinet", "write"] as const;
export type ClubRevisionSource = (typeof CLUB_REVISION_SOURCES)[number];

export const CLUB_REVISION_FIELDS = [
  ["slug", "Ник"],
  ["status", "Статус"],
  ["name", "Название"],
  ["headline", "Заголовок"],
  ["alias", "Дополнительное название"],
  ["about", "О нас"],
  ["city", "Город"],
  ["district", "Район"],
  ["address", "Адрес"],
  ["sports", "Направления"],
  ["hours", "Часы"],
  ["passes", "Абонементы"],
  ["groups", "Группы"],
  ["questions", "Вопросы"],
  ["photos", "Галерея"],
  ["logo", "Логотип"],
  ["phones", "Телефоны"],
  ["website", "Сайт"],
  ["telegram", "Telegram"],
  ["instagram", "Instagram"],
  ["email", "E-mail"],
  ["trainers", "Тренеры"],
  ["sheetLine", "Строка под направлениями"],
  ["promotions", "Акции"],
  ["planUntil", "Оплачено до"],
] as const;

const LONG_FIELDS = new Set(["about", "passes", "groups", "questions", "photos", "trainers", "promotions"]);

const SOURCE_LABEL: Record<string, string> = {
  admin: "Админка",
  cabinet: "Кабинет",
  write: "Запись",
};

const STATUS_LABEL: Record<string, string> = {
  draft: "черновик",
  published: "опубликована",
  hidden: "скрыта",
  archived: "черновик",
  declined: "отклонён",
};

const FIELD_LABEL = new Map<string, string>(CLUB_REVISION_FIELDS);

function present(key: string, value: string) {
  const text = key === "about" ? reviewPlainText(value) : value;
  return text.trim();
}

function blankSeed(value: string) {
  return value === "" || value === "0" || value === "нет";
}

/** Visible differences between two stored snapshots. `previous` null means the older copy was already dropped. */
export function clubRevisionChanges(
  previous: Record<string, string> | null,
  next: Record<string, string>,
): ClubRevisionChange[] {
  if (!previous) return [];
  const creating = Object.keys(previous).length === 0;
  const seen = new Set<string>();
  const keys = [
    ...CLUB_REVISION_FIELDS.map(([key]) => key),
    ...Object.keys(next),
    ...Object.keys(previous),
  ];
  const changes: ClubRevisionChange[] = [];
  for (const key of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    const before = present(key, previous[key] ?? "");
    const after = present(key, next[key] ?? "");
    if (before === after) continue;
    if (creating && blankSeed(after)) continue;
    changes.push({
      key,
      label: FIELD_LABEL.get(key) ?? key,
      before: creating ? "" : before,
      after,
      long: LONG_FIELDS.has(key),
    });
  }
  return changes;
}

function asRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    record[key] = item == null ? "" : String(item);
  }
  return record;
}

function actorLabel(actorUserId: string | null, firstName: string | null, lastName: string | null) {
  const name = [firstName, lastName].filter((part) => part && part.trim()).join(" ").trim();
  if (name) return name;
  return actorUserId ? "Аккаунт" : "Система";
}

function missingTable(error: unknown) {
  const current = error as { code?: string; cause?: { code?: string; message?: string }; message?: string };
  if (current.code === "42P01" || current.cause?.code === "42P01") return true;
  const message = `${current.message ?? ""} ${current.cause?.message ?? ""}`;
  return message.includes("club_revisions") && message.includes("does not exist");
}

function lineList(items: string[]) {
  return items.filter((item) => item.trim()).join("\n");
}

async function clubRevisionSnapshot(profileId: string): Promise<{ slug: string; snapshot: Record<string, string> } | null> {
  const [row] = await getDb()
    .select()
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(eq(clubBranches.profileId, profileId))
    .limit(1);
  if (!row) return null;
  const card = { ...row.club_branches, ...row.catalog_profiles };
  const contacts = await getDb()
    .select({ kind: contactPoints.kind, value: contactPoints.value })
    .from(contactPoints)
    .where(and(eq(contactPoints.profileId, profileId), eq(contactPoints.visibility, "public")));
  const trainers = await getDb()
    .select({
      slug: trainerProfiles.slug,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
    })
    .from(trainerBranchLinks)
    .innerJoin(trainerProfiles, eq(trainerProfiles.id, trainerBranchLinks.trainerProfileId))
    .where(
      and(
        eq(trainerBranchLinks.clubBranchId, profileId),
        inArray(trainerBranchLinks.status, ["active", "inactive"]),
      ),
    );
  const phones = contacts.filter((contact) => contact.kind === "phone").map((contact) => contact.value);
  const one = (kind: string) => contacts.find((contact) => contact.kind === kind)?.value ?? "";
  const photos = clubGalleryPhotos(card.photos).map((photo) =>
    [photo.path.split("?")[0], photo.caption, photo.kind === "video" ? "видео" : ""].filter(Boolean).join(" | "),
  );
  const snapshot: Record<string, string> = {
    slug: card.slug,
    status: STATUS_LABEL[clubCabinetStatus(card.status as "draft" | "published" | "hidden" | "archived" | "declined")] ?? card.status,
    name: card.name,
    headline: card.headline,
    alias: card.alias,
    about: card.about,
    city: card.city,
    district: card.district,
    address: card.address,
    sports: (card.sports ?? []).map((sport) => sport.label || sport.slug).join(", "),
    hours: card.hours,
    passes: lineList(
      clubPasses(card.passes).map((item) =>
        [item.title, item.price, item.oldPrice, item.period, item.note].filter(Boolean).join(" · "),
      ),
    ),
    groups: lineList(
      clubGroups(card.groups).map((item) =>
        [item.title, item.trainerSlug, item.starts.filter(Boolean).join(", ")].filter(Boolean).join(" · "),
      ),
    ),
    questions: lineList(clubQuestions(card.questions).map((item) => `${item.question} — ${item.answer}`)),
    photos: lineList(photos),
    logo: (card.logoPath ?? "").split("?")[0] ?? "",
    phones: phones.join(", "),
    website: one("website"),
    telegram: one("telegram"),
    instagram: one("instagram"),
    email: one("email"),
    trainers: lineList(
      trainers.map((trainer) => [trainer.firstName, trainer.lastName, trainer.slug].filter(Boolean).join(" ")),
    ),
    sheetLine: card.sheetLine,
    promotions: lineList(
      (card.promotions ?? []).map((item) => [item.title, item.text, item.until].filter(Boolean).join(" · ")),
    ),
    planUntil: (await clubAccountUntilByProfileIds([profileId])).get(profileId) ?? "",
  };
  return { slug: card.slug, snapshot };
}

function sameSnapshot(left: Record<string, string>, right: Record<string, string>) {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if ((left[key] ?? "") !== (right[key] ?? "")) return false;
  }
  return true;
}

/**
 * Stores the card after a write. A save that leaves the visible card unchanged
 * writes nothing. The journal row names field keys and keeps the about text and
 * phones out.
 */
export async function rememberClubRevision(
  profileId: string,
  input: {
    actorUserId?: string | null;
    source: ClubRevisionSource;
    kind?: "create" | "update" | "baseline";
  },
): Promise<string[]> {
  try {
    const current = await clubRevisionSnapshot(profileId);
    if (!current) return [];
    const [latest] = await getDb()
      .select({ snapshot: clubRevisions.snapshot })
      .from(clubRevisions)
      .where(eq(clubRevisions.profileId, profileId))
      .orderBy(desc(clubRevisions.id))
      .limit(1);
    const previous = latest ? asRecord(latest.snapshot) : null;
    if (previous && sameSnapshot(previous, current.snapshot)) return [];
    const kind = input.kind ?? (previous ? "update" : "create");
    const changes = clubRevisionChanges(previous ?? (kind === "create" ? {} : null), current.snapshot);
    const fields = changes.map((change) => change.key);
    await getDb().insert(clubRevisions).values({
      profileId,
      slug: current.slug,
      actorUserId: input.actorUserId ?? null,
      source: input.source,
      kind,
      snapshot: current.snapshot,
    });
    const kept = await getDb()
      .select({ id: clubRevisions.id })
      .from(clubRevisions)
      .where(eq(clubRevisions.profileId, profileId))
      .orderBy(desc(clubRevisions.id))
      .limit(CLUB_REVISION_KEEP);
    const keepIds = new Set(kept.map((row) => row.id));
    const extra = await getDb()
      .select({ id: clubRevisions.id })
      .from(clubRevisions)
      .where(eq(clubRevisions.profileId, profileId));
    for (const row of extra) {
      if (!keepIds.has(row.id)) {
        await getDb().delete(clubRevisions).where(eq(clubRevisions.id, row.id));
      }
    }
    if (kind === "baseline") return fields;
    const source = input.source;
    void writeLog({
      level: "info",
      domain: source === "admin" ? "admin" : "form",
      action: "club.revision",
      outcome: "success",
      message:
        source === "admin"
          ? "Карточка клуба изменена в админке."
          : source === "cabinet"
            ? "Карточка клуба изменена в кабинете."
            : "Карточка клуба изменена.",
      actorUserId: input.actorUserId ?? undefined,
      target: current.slug,
      context: { source, kind, fields },
    });
    return fields;
  } catch (error) {
    if (missingTable(error)) return [];
    logCaught("form", "club.revision", error, {
      actorUserId: input.actorUserId ?? undefined,
      target: profileId,
    });
    return [];
  }
}

export async function listClubRevisionViews(profileId: string): Promise<ClubRevisionView[]> {
  try {
    const rows = await getDb()
      .select({
        id: clubRevisions.id,
        createdAt: clubRevisions.createdAt,
        actorUserId: clubRevisions.actorUserId,
        source: clubRevisions.source,
        kind: clubRevisions.kind,
        snapshot: clubRevisions.snapshot,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(clubRevisions)
      .leftJoin(users, eq(users.id, clubRevisions.actorUserId))
      .where(eq(clubRevisions.profileId, profileId))
      .orderBy(desc(clubRevisions.id))
      .limit(CLUB_REVISION_KEEP);

    return rows.map((row, index) => {
      const older = rows[index + 1];
      const kind = row.kind === "create" || row.kind === "baseline" ? row.kind : "update";
      const next = asRecord(row.snapshot);
      const previous = older ? asRecord(older.snapshot) : kind === "create" ? {} : null;
      const changes = kind === "baseline" && !older ? [] : clubRevisionChanges(previous, next);
      let note = "";
      if (kind === "baseline" && !older) {
        note = "Сохранено текущее состояние. Следующее изменение покажет разницу.";
      } else if (!previous) {
        note = "Более ранние изменения не хранятся.";
      } else if (kind === "create") {
        note = "Карточка создана.";
      } else if (changes.length === 0) {
        note = "Видимый текст не изменился.";
      }
      return {
        id: row.id,
        at: row.createdAt.toISOString(),
        source: row.source,
        sourceLabel: SOURCE_LABEL[row.source] ?? SOURCE_LABEL.write,
        actor: actorLabel(row.actorUserId, row.firstName, row.lastName),
        kind,
        note,
        changes,
      };
    });
  } catch (error) {
    if (missingTable(error)) return [];
    throw error;
  }
}

export async function listClubActionViews(slug: string, profileId: string): Promise<ClubActionView[]> {
  const aliases = await getDb()
    .select({ slug: clubSlugAliases.slug })
    .from(clubSlugAliases)
    .where(eq(clubSlugAliases.profileId, profileId));
  const slugs = [...new Set([slug, ...aliases.map((row) => row.slug)])];
  const rows = await getDb()
    .select({
      id: appLogs.id,
      createdAt: appLogs.createdAt,
      actorUserId: appLogs.actorUserId,
      message: appLogs.message,
      action: appLogs.action,
      firstName: users.firstName,
      lastName: users.lastName,
    })
    .from(appLogs)
    .leftJoin(users, eq(users.id, appLogs.actorUserId))
    .where(
      and(
        or(...slugs.flatMap((item) => [eq(appLogs.target, item), like(appLogs.target, `${item}/%`)])),
        or(like(appLogs.action, "club.%"), like(appLogs.action, "admin.club_%")),
      ),
    )
    .orderBy(desc(appLogs.id))
    .limit(80);
  return rows.map((row) => ({
    id: row.id,
    at: row.createdAt.toISOString(),
    actor: actorLabel(row.actorUserId, row.firstName, row.lastName),
    message: row.message,
    action: row.action,
  }));
}
