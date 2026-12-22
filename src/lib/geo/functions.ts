import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequest } from "@tanstack/react-start/server";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { optionalAuthMiddleware, requireAuthMiddleware } from "@/auth/middleware";
import { isStaff } from "@/lib/auth/roles";
import { openDoorCookie } from "@/lib/catalog/door-cookie";
import { consumeRateLimit, RATE_LIMITED_MESSAGE, RATE_LIMITS } from "@/auth/rate-limit";
import { getDb } from "@/db";
import { trainerProfiles } from "@/db/schema";
import { assertStaff } from "@/lib/admin/access";
import { AuthError } from "@/lib/auth/errors";
import { editorHtml } from "@/lib/catalog/review-html";
import { isUnlistedTrainer } from "@/lib/catalog/unlisted-trainer";
import { clubTrainerPlacesForSlug } from "@/lib/clubs/trainer-places";
import { logCaught, writeLog } from "@/lib/log/logger";
import { addressQueryReady } from "@/lib/geo/normalize";
import { mirrorTrainingPlace, resolveTrainingPlaces, suggestCachedOrRemote } from "@/lib/geo/resolve";
import { suggestActorKey } from "@/lib/geo/suggest-actor";
import {
  MAP_TEMPORARILY_UNAVAILABLE,
  isSpecificAddress,
  placesFromProfile,
  placeLine,
  suggestAddressSchema,
  type AddressSuggestion,
  type TrainerPlace,
} from "@/lib/geo/schemas";

function toSuggestions(hits: AddressSuggestion[]): AddressSuggestion[] {
  return hits.filter((hit) => hit.displayName && hit.lat != null && hit.lng != null).slice(0, 5);
}

const suggestSlots = new Map<string, string>();

function watchSuggest(actor: string, ticket: string | undefined, query: string) {
  if (!ticket) return undefined;
  const slot = `${actor}:${ticket}`;
  suggestSlots.set(slot, query);
  return () => suggestSlots.get(slot) === query;
}

export const suggestAddress = createServerFn({ method: "POST" })
  .middleware([optionalAuthMiddleware])
  .validator(suggestAddressSchema)
  .handler(async ({ data, context }): Promise<{ suggestions: AddressSuggestion[]; unavailable: boolean }> => {
    if (!addressQueryReady(data.query)) return { suggestions: [], unavailable: false };
    const actor = suggestActorKey(context.user?.id, getRequest().headers.get("x-real-ip"));
    const stillCurrent = watchSuggest(actor, data.ticket, data.query);
    let gate: Promise<boolean> | null = null;
    const found = await suggestCachedOrRemote(
      data.query,
      () => {
        gate ??= consumeRateLimit(
          `geo:suggest:${actor}`,
          RATE_LIMITS.geocodeSuggest.windowMs,
          RATE_LIMITS.geocodeSuggest.max,
        ).then((limit) => limit.ok);
        return gate;
      },
      stillCurrent,
    );
    if (found.kind === "limited") throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    if (found.kind === "unavailable") {
      void writeLog({
        level: "warn",
        domain: "geo",
        action: "geo.suggest",
        outcome: "failure",
        message: MAP_TEMPORARILY_UNAVAILABLE,
        actorUserId: context.user?.id,
      });
      return { suggestions: [], unavailable: true };
    }
    return {
      unavailable: false,
      suggestions: toSuggestions(found.hits.map((hit) => ({
        displayName: hit.displayName,
        city: hit.city,
        district: hit.district,
        street: hit.street,
        region: hit.region,
        country: hit.country,
        lat: hit.lat,
        lng: hit.lng,
      }))),
    };
  });

export const getTrainerAddressFn = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ slug: z.string().trim().min(1).max(30) }))
  .handler(async ({ data, context }): Promise<{ places: Array<{ city: string; district: string; address: string; lat: number | null; lng: number | null }>; about: string }> => {
    try {
    const [row] = await getDb()
      .select({
        status: trainerProfiles.status,
        ownerUserId: trainerProfiles.ownerUserId,
        city: trainerProfiles.city,
        trainingPlaces: trainerProfiles.trainingPlaces,
        address: trainerProfiles.address,
        addressLat: trainerProfiles.addressLat,
        addressLng: trainerProfiles.addressLng,
        geocodeStatus: trainerProfiles.geocodeStatus,
        about: trainerProfiles.about,
        createdSource: trainerProfiles.createdSource,
      })
      .from(trainerProfiles)
      .where(eq(trainerProfiles.slug, data.slug))
      .limit(1);
    const owner = Boolean(context.user && row?.ownerUserId === context.user.id);
    const staff = isStaff(context.user?.roles ?? []);
    const preview = openDoorCookie(getCookie("trenio_trainer_preview")) === data.slug;
    if (row && row.status !== "published" && !owner && !staff && !preview) {
      return { places: [], about: "" };
    }
    if (isUnlistedTrainer(data.slug)) return { places: [], about: editorHtml(row?.about ?? []) };
    const live = row?.createdSource === "branch_created" ? await clubTrainerPlacesForSlug(data.slug) : null;
    const stored = live ? live.places : placesFromProfile(row ?? {});
    const specific = stored.filter((place) => isSpecificAddress(place.address));
    const cityName = (live?.city || row?.city || "").trim();
    const shown = specific.length > 0
      ? specific
      : stored.length > 0
        ? stored
        : cityName
          ? [{ city: cityName, district: "", address: "", lat: null, lng: null, geocodeStatus: null }]
          : [];
    const places = shown.map((place) => {
      const mapped = place.geocodeStatus === "ok" && place.lat != null && place.lng != null;
      return {
        city: place.city,
        district: place.district,
        address: place.address,
        lat: mapped ? place.lat : null,
        lng: mapped ? place.lng : null,
      };
    }).filter((place) => placeLine(place));
    return { places, about: editorHtml(row?.about ?? []) };
    } catch (error) {
      logCaught("geo", "geo.address", error, { target: data.slug });
      throw error;
    }
  });

export const adminGeocodeTrainer = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }): Promise<{ places: TrainerPlace[]; message: string }> => {
    assertStaff(context.user.roles);
    const limit = await consumeRateLimit(
      `geo:admin:${context.user.id}`,
      RATE_LIMITS.geocodeUser.windowMs,
      RATE_LIMITS.geocodeUser.max,
    );
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");

    const db = getDb();
    const [existing] = await db.select().from(trainerProfiles).where(eq(trainerProfiles.id, data.id)).limit(1);
    if (!existing) throw new AuthError("Профиль тренера не найден.", "VALIDATION");
    const stored = placesFromProfile(existing);
    if (stored.length === 0) throw new AuthError("Сначала сохраните адрес текстом.", "VALIDATION");

    const resolved = await resolveTrainingPlaces(stored, stored, { force: true });
    const places = resolved.map((place) => {
      const previous = stored.find((item) => item.city === place.city && item.district === place.district && item.address === place.address);
      if (place.geocodeStatus === "pending" && previous?.geocodeStatus === "ok" && previous.lat != null && previous.lng != null) {
        return previous;
      }
      return place;
    });
    const mirror = mirrorTrainingPlace(places);
    await db.update(trainerProfiles).set({
      trainingPlaces: places,
      address: mirror.address,
      addressLat: mirror.addressLat,
      addressLng: mirror.addressLng,
      geocodeStatus: mirror.geocodeStatus,
      updatedAt: new Date(),
    }).where(eq(trainerProfiles.id, existing.id));

    const pending = places.some((place) => place.geocodeStatus === "pending");
    const missing = places.some((place) => place.geocodeStatus === "not_found");
    const message = pending
      ? "Сервис карт сейчас недоступен. Прежняя точка на карте сохранена."
      : missing
        ? "Часть адресов не найдена. На карточке останется текст."
        : "Точка на карте обновлена.";
    return { places, message };
  });
