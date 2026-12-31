import { randomBytes, randomUUID } from "node:crypto";

import { and, eq, ne } from "drizzle-orm";

import { hashPassword } from "@/auth/password";
import { closeDb, getDb } from "@/db";
import {
  catalogProfiles,
  clubBranches,
  clubMemberships,
  contactPoints,
  trainerBranchLinks,
  trainerProfiles,
  userRoles,
  users,
} from "@/db/schema";
import { trainerSportsFromSlugs } from "@/lib/catalog/sport-taxonomy";
import { clubSlug } from "@/lib/clubs/model";
import { clubGroups, type ClubGroup } from "@/lib/clubs/rules";
import type { ClubBranchType } from "@/db/schema/club-branches";

const EMAIL = "club.preview@trenio.local";
const PASSWORD = "ClubPreview!2026";

type MockClub = {
  name: string;
  type: ClubBranchType;
  brandName: string;
  city: string;
  district: string;
  address: string;
  sportSlugs: string[];
  audiences: Array<"adult" | "teen" | "kid">;
  formats: Array<"individual" | "group">;
  amenities: string[];
  hours: string;
  priceFrom: number;
  priceLabel: string;
  photos: string[];
  about: string;
};

const MOCK_CLUBS: MockClub[] = [
  {
    name: "Ринг · макет",
    type: "club",
    brandName: "Ринг",
    city: "Минск",
    district: "Центральный",
    address: "ул. Кальварийская, 21",
    sportSlugs: ["boks"],
    audiences: ["adult", "teen"],
    formats: ["individual", "group"],
    amenities: ["Ринг", "Мешки", "Раздевалка", "Душ", "Парковка"],
    hours: "Ежедневно, 7:00–23:00",
    priceFrom: 25,
    priceLabel: "групповое занятие",
    photos: ["/images/categories/edinoborstva.webp", "/images/categories/edinoborstva-card.webp"],
    about:
      "Локальный макет клуба единоборств: ринг, зона мешков и групповые занятия по боксу. Показывает подробный профиль с фотографиями, инфраструктурой и ценой.",
  },
  {
    name: "Тишина · макет",
    type: "studio",
    brandName: "Тишина",
    city: "Гродно",
    district: "Центр",
    address: "ул. Советская, 14",
    sportSlugs: ["yoga", "pilates"],
    audiences: ["adult"],
    formats: ["individual", "group"],
    amenities: ["Коврики", "Раздевалка", "Душ", "Чай"],
    hours: "Пн–сб, 8:00–21:00",
    priceFrom: 20,
    priceLabel: "групповое занятие",
    photos: [
      "/images/categories/yoga-pilates-i-rastyazhka.webp",
      "/images/categories/yoga-pilates-i-rastyazhka-card.webp",
    ],
    about:
      "Локальный макет небольшой студии йоги и пилатеса. Подходит для проверки страницы с двумя направлениями, спокойным описанием и групповым форматом.",
  },
  {
    name: "Волна · макет",
    type: "pool",
    brandName: "Волна",
    city: "Гомель",
    district: "Советский",
    address: "ул. Советская, 8",
    sportSlugs: ["plavanie"],
    audiences: ["adult", "kid", "teen"],
    formats: ["individual", "group"],
    amenities: ["Дорожки 25 м", "Детская чаша", "Раздевалка", "Сауна"],
    hours: "Ежедневно, 6:30–22:00",
    priceFrom: 15,
    priceLabel: "разовое посещение",
    photos: [
      "/images/categories/plavanie-i-vodnye-trenirovki.webp",
      "/images/categories/plavanie-i-vodnye-trenirovki-card.webp",
    ],
    about:
      "Локальный макет бассейна с дорожками для взрослых и детскими группами. Проверяет тип «бассейн», смешанную аудиторию и цену разового посещения.",
  },
  {
    name: "Вектор · макет",
    type: "gym",
    brandName: "Вектор",
    city: "Витебск",
    district: "Центр",
    address: "пр. Строителей, 12",
    sportSlugs: ["trenazherka", "krossfit"],
    audiences: ["adult"],
    formats: ["individual", "group"],
    amenities: ["Свободные веса", "Тренажёры", "Зона кроссфита", "Душ"],
    hours: "Пн–пт, 6:00–23:00 · сб–вс, 8:00–20:00",
    priceFrom: 30,
    priceLabel: "разовое посещение",
    photos: [
      "/images/categories/fitnes-i-trenirovki-v-zale.webp",
      "/images/categories/ofp-i-sportivnaya-podgotovka.webp",
    ],
    about:
      "Локальный макет фитнес-зала с силовой зоной и групповыми занятиями. Используется для проверки нескольких направлений и подробного режима работы.",
  },
  {
    name: "Старт · макет",
    type: "section",
    brandName: "Старт",
    city: "Брест",
    district: "Центр",
    address: "ул. Спортивная, 5",
    sportSlugs: ["detskaya"],
    audiences: ["kid"],
    formats: ["group"],
    amenities: ["Детский зал", "Маты", "Зона для родителей"],
    hours: "Пн, ср, пт, 16:00–19:00",
    priceFrom: 18,
    priceLabel: "пробное занятие",
    photos: [
      "/images/categories/gimnastika-i-akrobatika.webp",
      "/images/categories/gimnastika-i-akrobatika-card.webp",
    ],
    about:
      "Локальный макет детской секции гимнастики. Помогает проверить карточку секции, детскую аудиторию, групповой формат и пробное занятие.",
  },
];

async function ensureOwner() {
  const db = getDb();
  const [existing] = await db.select().from(users).where(eq(users.email, EMAIL)).limit(1);
  const [owner] = existing
    ? await db
        .update(users)
        .set({
          passwordHash: await hashPassword(PASSWORD),
          passwordSetAt: existing.passwordSetAt ?? new Date(),
          emailVerifiedAt: existing.emailVerifiedAt ?? new Date(),
          status: "active",
          firstName: "Проверка",
          lastName: "Клуба",
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning()
    : await db
        .insert(users)
        .values({
          email: EMAIL,
          passwordHash: await hashPassword(PASSWORD),
          passwordSetAt: new Date(),
          emailVerifiedAt: new Date(),
          firstName: "Проверка",
          lastName: "Клуба",
          status: "active",
          lastSignupIntent: "client_signup",
        })
        .returning();
  if (!owner) throw new Error("The local owner could not be created.");
  await db.insert(userRoles).values({ userId: owner.id, role: "user" }).onConflictDoNothing();
  await db.insert(userRoles).values({ userId: owner.id, role: "club" }).onConflictDoNothing();
  return owner;
}

async function upsertClub(ownerId: string, mock: MockClub, groups: ClubGroup[] = []) {
  const db = getDb();
  const sports = trainerSportsFromSlugs(mock.sportSlugs).sports;
  if (sports.length !== mock.sportSlugs.length) throw new Error(`Unknown sport in ${mock.name}`);
  const [existing] = await db
    .select({ id: catalogProfiles.id, slug: catalogProfiles.slug })
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(and(eq(clubBranches.name, mock.name), eq(catalogProfiles.city, mock.city)))
    .limit(1);
  const id = existing?.id ?? randomUUID();
  const slug = existing?.slug ?? clubSlug(mock.name, mock.city, id);
  const now = new Date();

  await db.transaction(async (tx) => {
    if (existing) {
      await tx
        .update(catalogProfiles)
        .set({ status: "published", citySlug: "", updatedAt: now })
        .where(eq(catalogProfiles.id, id));
      await tx
        .update(clubBranches)
        .set({
          type: mock.type,
          brandName: mock.brandName,
          about: mock.about,
          district: mock.district,
          address: mock.address,
          addressLat: null,
          addressLng: null,
          geocodeStatus: null,
          onlineOnly: false,
          sports,
          audiences: mock.audiences,
          formats: mock.formats,
          amenities: mock.amenities,
          hours: mock.hours,
          priceFrom: mock.priceFrom,
          priceLabel: mock.priceLabel,
          photos: mock.photos,
          groups,
          createdSource: "local",
          updatedAt: now,
        })
        .where(eq(clubBranches.profileId, id));
    } else {
      await tx.insert(catalogProfiles).values({
        id,
        kind: "club_branch",
        slug,
        status: "published",
        city: mock.city,
        citySlug: "",
      });
      await tx.insert(clubBranches).values({
        profileId: id,
        name: mock.name,
        type: mock.type,
        brandName: mock.brandName,
        about: mock.about,
        district: mock.district,
        address: mock.address,
        onlineOnly: false,
        sports,
        audiences: mock.audiences,
        formats: mock.formats,
        amenities: mock.amenities,
        hours: mock.hours,
        priceFrom: mock.priceFrom,
        priceLabel: mock.priceLabel,
        photos: mock.photos,
        groups,
        createdSource: "local",
      });
    }
    await tx
      .insert(clubMemberships)
      .values({ profileId: id, userId: ownerId, role: "owner", status: "active" })
      .onConflictDoUpdate({
        target: [clubMemberships.profileId, clubMemberships.userId],
        set: { role: "owner", status: "active", updatedAt: now },
      });
    await tx
      .insert(contactPoints)
      .values({
        profileId: id,
        kind: "email",
        value: EMAIL,
        purpose: "public",
        visibility: "public",
        verifiedAt: now,
      })
      .onConflictDoUpdate({
        target: [contactPoints.profileId, contactPoints.kind, contactPoints.value],
        set: { purpose: "public", visibility: "public", verifiedAt: now, updatedAt: now },
      });
  });
  return slug;
}

type MockTrainer = {
  slug: string;
  firstName: string;
  lastName: string;
  headline: string;
  status: "published";
  experienceYears: number;
  priceFrom: number;
};

/** Other mock halls each keep two of the club-created cards, so the club list has a trainer column. */
const MOCK_HALL_TRAINERS: Record<number, readonly string[]> = {
  1: ["mock-lesnaya", "mock-grin"],
  2: ["mock-kotov", "mock-danilov"],
  3: ["mock-grin", "mock-lesnaya"],
  4: ["mock-danilov", "mock-kotov"],
};

/** Existing published independent cards. Local test links only; the cards stay SM. */
const MOCK_LINKED_TRAINER_SLUGS = [
  "elsakov_ivan",
  "kriss_krezz",
  "koteyka.fit",
  "klimko_alexei",
] as const;

const BRONXGYM_SLUG = "bronxgym_pushkina";
const BRONXGYM_MOCK_GROUP_PREFIX = "bronx-mock-";

/** Original BronxGym rows stay with the trainers who already stand on that club. */
const BRONXGYM_HOME_TRAINERS = [
  "ar.boxing.by",
  "andronik_kickboxing",
  "hdv.muaythai.kids_coach",
  "farkhad_akhmejanau",
  "kazak_grigory",
  "levsha_team",
  "shum_ann",
  "antipenko.training",
  "ar.boxing.by",
] as const;

/** Extra local rows so each mock trainer has a BronxGym schedule line of their own. */
const BRONXGYM_MOCK_GROUPS: ClubGroup[] = [
  { id: "bronx-mock-kotov", title: "Бокс, макет", starts: ["18:00", "", "18:00", "", "18:00", "", ""], trainerSlug: "mock-kotov" },
  { id: "bronx-mock-lesnaya", title: "Бокс, макет", starts: ["", "18:00", "", "18:00", "", "", ""], trainerSlug: "mock-lesnaya" },
  { id: "bronx-mock-grin", title: "Бокс, макет", starts: ["18:30", "", "18:30", "", "18:30", "", ""], trainerSlug: "mock-grin" },
  { id: "bronx-mock-danilov", title: "Бокс, макет", starts: ["", "18:30", "", "18:30", "", "", ""], trainerSlug: "mock-danilov" },
  { id: "bronx-mock-elsakov", title: "Бокс, макет", starts: ["19:30", "", "19:30", "", "19:30", "", ""], trainerSlug: "elsakov_ivan" },
  { id: "bronx-mock-krezz", title: "Кикбоксинг, макет", starts: ["", "19:30", "", "19:30", "", "", ""], trainerSlug: "kriss_krezz" },
  { id: "bronx-mock-koteyka", title: "Тайский бокс, макет", starts: ["20:00", "", "20:00", "", "", "", ""], trainerSlug: "koteyka.fit" },
  { id: "bronx-mock-klimko", title: "ОФП, макет", starts: ["", "", "", "", "", "09:00", ""], trainerSlug: "klimko_alexei" },
];

/** Stored groups for the local boxing club. Each row is assigned to a club-created trainer. */
const MOCK_CLUB_GROUPS: ClubGroup[] = [
  {
    id: "ring-kotov-am",
    title: "Бокс, утро",
    starts: ["08:00", "08:00", "08:00", "08:00", "08:00", "", ""],
    trainerSlug: "mock-kotov",
  },
  {
    id: "ring-lesnaya-teen",
    title: "Бокс, подростки",
    starts: ["17:15", "", "17:15", "", "17:15", "", ""],
    trainerSlug: "mock-lesnaya",
  },
  {
    id: "ring-grin-spar",
    title: "Спарринг",
    starts: ["", "17:15", "", "17:15", "", "", ""],
    trainerSlug: "mock-grin",
  },
  {
    id: "ring-danilov-eve",
    title: "Бокс, вечер",
    starts: ["19:00", "", "19:00", "", "19:00", "", ""],
    trainerSlug: "mock-danilov",
  },
  {
    id: "ring-kotov-night",
    title: "Бокс, поздняя группа",
    starts: ["20:30", "", "20:30", "", "", "", ""],
    trainerSlug: "mock-kotov",
  },
];

const MOCK_CLUB_TRAINERS: MockTrainer[] = [
  {
    slug: "mock-kotov",
    firstName: "Илья",
    lastName: "Котов",
    headline: "Бокс для взрослых и подростков",
    status: "published",
    experienceYears: 8,
    priceFrom: 35,
  },
  {
    slug: "mock-lesnaya",
    firstName: "Мария",
    lastName: "Лесная",
    headline: "Групповые занятия и постановка удара",
    status: "published",
    experienceYears: 5,
    priceFrom: 30,
  },
  {
    slug: "mock-grin",
    firstName: "Павел",
    lastName: "Грин",
    headline: "Индивидуальная подготовка к спаррингу",
    status: "published",
    experienceYears: 3,
    priceFrom: 40,
  },
  {
    slug: "mock-danilov",
    firstName: "Кирилл",
    lastName: "Данилов",
    headline: "Утренняя группа, работа на мешках",
    status: "published",
    experienceYears: 6,
    priceFrom: 28,
  },
];

async function upsertClubTrainers(ownerId: string, clubProfileId: string) {
  const db = getDb();
  const sports = trainerSportsFromSlugs(["boks"]).sports;
  if (sports.length !== 1) throw new Error("Boxing is missing from the sport list.");
  const now = new Date();
  for (const mock of MOCK_CLUB_TRAINERS) {
    const [existing] = await db
      .select({ id: trainerProfiles.id })
      .from(trainerProfiles)
      .where(eq(trainerProfiles.slug, mock.slug))
      .limit(1);
    const id = existing?.id ?? randomUUID();
    const fullName = `${mock.firstName} ${mock.lastName}`;
    const claimToken = randomBytes(16).toString("hex");
    if (existing) {
      await db
        .update(trainerProfiles)
        .set({
          firstName: mock.firstName,
          lastName: mock.lastName,
          fullName,
          headline: mock.headline,
          status: mock.status,
          verified: true,
          claimStatus: "claimed",
          createdSource: "branch_created",
          ownerUserId: ownerId,
          city: "Минск",
          citySlug: "minsk",
          sports,
          primarySport: sports[0],
          experienceYears: mock.experienceYears,
          priceFrom: mock.priceFrom,
          audiences: ["adult", "teen"],
          formats: ["individual", "group"],
          updatedAt: now,
        })
        .where(eq(trainerProfiles.id, id));
    } else {
      await db.insert(catalogProfiles).values({
        id,
        kind: "trainer",
        slug: mock.slug,
        status: mock.status,
        city: "Минск",
        citySlug: "minsk",
      });
      await db.insert(trainerProfiles).values({
        id,
        catalogProfileId: id,
        slug: mock.slug,
        instagramHandle: mock.slug,
        sourceUrl: `https://trenio.local/trainers/${mock.slug}`,
        status: mock.status,
        verified: true,
        claimStatus: "claimed",
        createdSource: "branch_created",
        ownerUserId: ownerId,
        firstName: mock.firstName,
        lastName: mock.lastName,
        fullName,
        headline: mock.headline,
        bio: `${fullName} ведёт бокс в клубе «Ринг · макет». Локальная карточка для проверки списка тренеров клуба.`,
        sports,
        primarySport: sports[0],
        audiences: ["adult", "teen"],
        formats: ["individual", "group"],
        city: "Минск",
        citySlug: "minsk",
        district: "Центральный",
        address: "ул. Кальварийская, 21",
        experienceYears: mock.experienceYears,
        priceFrom: mock.priceFrom,
        claimToken,
        claimPath: `/trainers/claim/${claimToken}`,
      });
    }
    await db
      .update(catalogProfiles)
      .set({ status: mock.status, city: "Минск", citySlug: "minsk", updatedAt: now })
      .where(eq(catalogProfiles.id, id));
    await db
      .insert(trainerBranchLinks)
      .values({
        trainerProfileId: id,
        clubBranchId: clubProfileId,
        status: "active",
        source: "branch_added",
        isPrimary: true,
      })
      .onConflictDoUpdate({
        target: [trainerBranchLinks.trainerProfileId, trainerBranchLinks.clubBranchId],
        set: { status: "active", source: "branch_added", isPrimary: true, updatedAt: now },
      });
  }
}

async function linkTrainerToClub(clubProfileId: string, slug: string, independentOnly: boolean) {
  const db = getDb();
  const now = new Date();
  const [trainer] = await db
    .select({
      id: trainerProfiles.id,
      status: trainerProfiles.status,
      createdSource: trainerProfiles.createdSource,
    })
    .from(trainerProfiles)
    .where(
      independentOnly
        ? and(eq(trainerProfiles.slug, slug), ne(trainerProfiles.createdSource, "branch_created"))
        : eq(trainerProfiles.slug, slug),
    )
    .limit(1);
  if (!trainer || trainer.status !== "published") {
    console.warn(`Skip club mock trainer: ${slug}`);
    return false;
  }
  await db
    .insert(trainerBranchLinks)
    .values({
      trainerProfileId: trainer.id,
      clubBranchId: clubProfileId,
      status: "active",
      source: "branch_added",
      isPrimary: false,
    })
    .onConflictDoUpdate({
      target: [trainerBranchLinks.trainerProfileId, trainerBranchLinks.clubBranchId],
      set: { status: "active", source: "branch_added", updatedAt: now },
    });
  return true;
}

async function upsertLinkedTrainers(clubProfileId: string) {
  const linked: string[] = [];
  for (const slug of MOCK_LINKED_TRAINER_SLUGS) {
    if (await linkTrainerToClub(clubProfileId, slug, true)) linked.push(slug);
  }
  return linked;
}

async function upsertBronxgymMocks() {
  const db = getDb();
  const [club] = await db
    .select({ id: catalogProfiles.id, groups: clubBranches.groups })
    .from(catalogProfiles)
    .innerJoin(clubBranches, eq(clubBranches.profileId, catalogProfiles.id))
    .where(eq(catalogProfiles.slug, BRONXGYM_SLUG))
    .limit(1);
  if (!club) {
    console.warn(`Skip BronxGym mocks: ${BRONXGYM_SLUG} is missing.`);
    return { linked: [] as string[], groups: 0 };
  }
  const slugs = [...MOCK_CLUB_TRAINERS.map((trainer) => trainer.slug), ...MOCK_LINKED_TRAINER_SLUGS];
  const linked: string[] = [];
  for (const slug of slugs) {
    if (await linkTrainerToClub(club.id, slug, false)) linked.push(slug);
  }
  const stored = clubGroups(club.groups).filter((group) => !group.id.startsWith(BRONXGYM_MOCK_GROUP_PREFIX));
  const groups = [
    ...stored.map((group, index) => ({
      ...group,
      trainerSlug: BRONXGYM_HOME_TRAINERS[index] ?? group.trainerSlug,
    })),
    ...BRONXGYM_MOCK_GROUPS,
  ];
  await db
    .update(clubBranches)
    .set({ groups, updatedAt: new Date() })
    .where(eq(clubBranches.profileId, club.id));
  return { linked, groups: groups.length };
}

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Club mockups must stay local.");
  const owner = await ensureOwner();
  const slugs = [];
  for (const [index, mock] of MOCK_CLUBS.entries()) {
    slugs.push(await upsertClub(owner.id, mock, index === 0 ? MOCK_CLUB_GROUPS : []));
  }
  const firstSlug = slugs[0];
  if (!firstSlug) throw new Error("The local boxing club was not saved.");
  const [club] = await getDb()
    .select({ id: catalogProfiles.id })
    .from(catalogProfiles)
    .where(eq(catalogProfiles.slug, firstSlug))
    .limit(1);
  if (!club) throw new Error("The local boxing club is missing.");
  await upsertClubTrainers(owner.id, club.id);
  for (const [index, trainers] of Object.entries(MOCK_HALL_TRAINERS)) {
    const slug = slugs[Number(index)];
    if (!slug) continue;
    const [hall] = await getDb()
      .select({ id: catalogProfiles.id })
      .from(catalogProfiles)
      .where(eq(catalogProfiles.slug, slug))
      .limit(1);
    if (!hall) continue;
    for (const trainerSlug of trainers) await linkTrainerToClub(hall.id, trainerSlug, false);
  }
  const linked = await upsertLinkedTrainers(club.id);
  const bronx = await upsertBronxgymMocks();
  console.info(`Local club mockups: ${slugs.length}`);
  console.info(slugs.map((slug) => `/clubs/${slug}`).join("\n"));
  console.info(`Local club trainers: ${MOCK_CLUB_TRAINERS.length}`);
  console.info(`Local linked trainers: ${linked.length} ${linked.join(", ")}`);
  console.info(`Local BronxGym mocks: ${bronx.linked.length} ${bronx.linked.join(", ")}`);
  console.info(`Local BronxGym groups: ${bronx.groups}`);
  console.info(`Local cabinet account: ${EMAIL} / ${PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closeDb);
