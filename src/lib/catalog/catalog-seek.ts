export type CatalogSeek = "trainer" | "club";

const KEY = "trenio_catalog_seek";

export function readCatalogSeek(): CatalogSeek {
  if (typeof window === "undefined") return "trainer";
  try {
    return window.localStorage.getItem(KEY) === "club" ? "club" : "trainer";
  } catch {
    return "trainer";
  }
}

export function writeCatalogSeek(mode: CatalogSeek) {
  if (typeof window === "undefined") return;
  try {
    if (mode === "club") window.localStorage.setItem(KEY, "club");
    else window.localStorage.removeItem(KEY);
  } catch {
    // A private window can refuse storage. The choice still applies on this page.
  }
}
