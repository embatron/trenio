import assert from "node:assert/strict";
import test from "node:test";

import { blogRevisionChanges, sameAuthorBurst } from "./revisions.ts";

test("a new article shows the title and skips the empty draft", () => {
  const changes = blogRevisionChanges(
    {},
    {
      title: "Разминка",
      dek: "",
      category: "Тренажёрный зал",
      cover: "",
      body: "",
      status: "черновик",
      note: "",
    },
  );
  assert.deepEqual(
    changes.map((change) => change.label),
    ["Заголовок", "Вид спорта"],
  );
  assert.equal(changes[0]?.after, "Разминка");
  assert.equal(changes[0]?.before, "");
});

test("an edit shows the previous text and the new text", () => {
  const changes = blogRevisionChanges(
    { title: "Разминка", body: "Первая версия", status: "черновик" },
    { title: "Разминка", body: "Вторая версия", status: "на модерации" },
  );
  assert.deepEqual(
    changes.map((change) => [change.label, change.before, change.after]),
    [
      ["Текст", "Первая версия", "Вторая версия"],
      ["Статус", "черновик", "на модерации"],
    ],
  );
  assert.equal(changes[0]?.long, true);
});

test("a dropped older copy has no invented diff", () => {
  assert.deepEqual(blogRevisionChanges(null, { title: "Разминка" }), []);
});

test("an author typing again within ten minutes keeps the same revision", () => {
  const now = Date.parse("2026-11-28T12:00:00Z");
  const recent = {
    source: "author",
    actorUserId: "user-1",
    createdAt: new Date(now - 60_000),
  };
  assert.equal(sameAuthorBurst(recent, "user-1", now), true);
  assert.equal(sameAuthorBurst(recent, "user-2", now), false);
  assert.equal(
    sameAuthorBurst(
      { source: "staff", actorUserId: "user-1", createdAt: recent.createdAt },
      "user-1",
      now,
    ),
    false,
  );
  assert.equal(
    sameAuthorBurst({ ...recent, createdAt: new Date(now - 11 * 60_000) }, "user-1", now),
    false,
  );
  assert.equal(sameAuthorBurst(null, "user-1", now), false);
});
