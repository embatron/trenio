import assert from "node:assert/strict";
import test from "node:test";

import { clubRevisionChanges } from "./revision";
import { CLUB_REVISION_KEEP } from "./revision-view";

test("a club keeps two hundred revisions", () => {
  assert.equal(CLUB_REVISION_KEEP, 200);
});

test("revision keeps only the fields whose visible text changed", () => {
  const changes = clubRevisionChanges(
    { about: "<p>Было</p>", status: "черновик", phones: "" },
    { about: "<p>Стало</p>", status: "черновик", phones: "+375 29 111-22-33" },
  );
  assert.deepEqual(
    changes.map((change) => change.key),
    ["about", "phones"],
  );
  assert.equal(changes[0]?.before, "Было");
  assert.equal(changes[0]?.after, "Стало");
  assert.equal(changes[0]?.long, true);
  assert.equal(changes[1]?.label, "Телефоны");
});

test("a new card lists filled fields and skips empty seeds", () => {
  const changes = clubRevisionChanges(
    {},
    { about: "<p>Текст</p>", phones: "", name: "Зал", status: "черновик" },
  );
  assert.deepEqual(
    changes.map((change) => change.key),
    ["status", "name", "about"],
  );
  assert.equal(changes[0]?.before, "");
  assert.equal(changes[2]?.after, "Текст");
});

test("a dropped older snapshot has no invented diff", () => {
  assert.deepEqual(clubRevisionChanges(null, { about: "Текст" }), []);
});

test("clearing a field stays visible", () => {
  const changes = clubRevisionChanges({ headline: "Был заголовок" }, { headline: "" });
  assert.equal(changes.length, 1);
  assert.equal(changes[0]?.before, "Был заголовок");
  assert.equal(changes[0]?.after, "");
});
