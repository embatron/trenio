import type { ClubTableStats } from "./pulse";

export type TableStatKey = "shows" | "visits" | "clicks" | "bookings";
export type TableStatSort = { key: TableStatKey; dir: "desc" | "asc" } | null;

export const TABLE_STAT_HEADS: { key: TableStatKey; label: string; icon: "stats" | "eye" | "contacts" | "bookings" }[] = [
  { key: "shows", label: "Показы", icon: "stats" },
  { key: "visits", label: "Заходы", icon: "eye" },
  { key: "clicks", label: "Клики", icon: "contacts" },
  { key: "bookings", label: "Записи", icon: "bookings" },
];

/** First click is high to low, the second is low to high, the third restores the original order. */
export function nextTableStatSort(current: TableStatSort, key: TableStatKey): TableStatSort {
  if (!current || current.key !== key) return { key, dir: "desc" };
  if (current.dir === "desc") return { key, dir: "asc" };
  return null;
}

export function tableStatSortLabel(label: string, sort: TableStatSort, key: TableStatKey) {
  if (!sort || sort.key !== key) return `${label}, сортировать`;
  return sort.dir === "desc" ? `${label}, сначала большие` : `${label}, сначала меньшие`;
}

export function sortByTableStat<T>(
  rows: T[],
  statsOf: (row: T) => Pick<ClubTableStats, TableStatKey> | null,
  sort: TableStatSort,
): T[] {
  if (!sort) return rows;
  return rows
    .map((row, index) => ({ row, index, stats: statsOf(row) }))
    .sort((left, right) => {
      if (!left.stats && !right.stats) return left.index - right.index;
      if (!left.stats) return 1;
      if (!right.stats) return -1;
      const diff = left.stats[sort.key] - right.stats[sort.key];
      if (diff === 0) return left.index - right.index;
      return sort.dir === "desc" ? -diff : diff;
    })
    .map((item) => item.row);
}
