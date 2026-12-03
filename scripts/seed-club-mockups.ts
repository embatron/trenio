import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { hashPassword } from "@/auth/password";
import { closeDb, getDb } from "@/db";
import {
  catalogProfiles,
  clubBranches,
  clubMemberships,
  contactPoints,
  userRoles,
  users,
} from "@/db/schema";
import { trainerSportsFromSlugs } from "@/lib/catalog/sport-taxonomy";
import { clubSlug } from "@/lib/clubs/model";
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

async function upsertClub(ownerId: string, mock: MockClub) {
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

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Club mockups must stay local.");
  const owner = await ensureOwner();
  const slugs = [];
  for (const mock of MOCK_CLUBS) slugs.push(await upsertClub(owner.id, mock));
  console.info(`Local club mockups: ${slugs.length}`);
  console.info(slugs.map((slug) => `/clubs/${slug}`).join("\n"));
  console.info(`Local cabinet account: ${EMAIL} / ${PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closeDb);
