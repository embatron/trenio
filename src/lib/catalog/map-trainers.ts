import { createServerFn } from "@tanstack/react-start";

import { areaSchema } from "@/lib/catalog/map-area-input";
import { logCaught } from "@/lib/log/logger";

export type {
  MapArea,
  MapAreaFeature,
  MapAreaTrainer,
  MapTrainer,
  MapTrainerPlace,
} from "@/lib/catalog/map-area";

/** The ten cities with the most published trainers, in that order. */
export const listMapCityHintsFn = createServerFn({ method: "GET" })
  .handler(async () => {
    try {
      const { loadRepresentedMapCities } = await import("@/lib/catalog/map-area");
      return await loadRepresentedMapCities();
    } catch (error) {
      logCaught("map", "map.cities", error);
      const { BELARUS_QUICK_CITIES } = await import("@/lib/catalog/city-taxonomy");
      return [...BELARUS_QUICK_CITIES];
    }
  });

/** One frame of the public map: clusters or pins, plus one page of the nearest trainers. */
export const listMapAreaFn = createServerFn({ method: "GET" })
  .validator(areaSchema)
  .handler(async ({ data }) => {
    try {
      const { loadMapArea } = await import("@/lib/catalog/map-area");
      return await loadMapArea(data);
    } catch (error) {
      logCaught("map", "map.area", error);
      throw error;
    }
  });
