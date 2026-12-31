import assert from "node:assert/strict";
import test from "node:test";

import { nextTableStatSort, sortByTableStat } from "./table-sort";

const rows = [
  { slug: "a", shows: 2, visits: 1, clicks: 0, bookings: 4 },
  { slug: "b", shows: 9, visits: 1, clicks: 3, bookings: 0 },
  { slug: "c", shows: 2, visits: 8, clicks: 1, bookings: 1 },
];

test("a stats click sorts high to low, then low to high, then restores the original order", () => {
  assert.deepEqual(nextTableStatSort(null, "shows"), { key: "shows", dir: "desc" });
  assert.deepEqual(nextTableStatSort({ key: "shows", dir: "desc" }, "shows"), { key: "shows", dir: "asc" });
  assert.equal(nextTableStatSort({ key: "shows", dir: "asc" }, "shows"), null);
  assert.deepEqual(nextTableStatSort({ key: "shows", dir: "asc" }, "visits"), { key: "visits", dir: "desc" });
});

test("rows without stats stay last and equal figures keep the original order", () => {
  const sorted = sortByTableStat(
    [...rows, { slug: "pending", shows: 0, visits: 0, clicks: 0, bookings: 0 }],
    (row) => (row.slug === "pending" ? null : row),
    { key: "shows", dir: "desc" },
  );
  assert.deepEqual(sorted.map((row) => row.slug), ["b", "a", "c", "pending"]);
  const low = sortByTableStat(rows, (row) => row, { key: "shows", dir: "asc" });
  assert.deepEqual(low.map((row) => row.slug), ["a", "c", "b"]);
  assert.deepEqual(sortByTableStat(rows, (row) => row, null).map((row) => row.slug), ["a", "b", "c"]);
});
