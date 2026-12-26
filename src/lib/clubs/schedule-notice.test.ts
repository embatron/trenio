import assert from "node:assert/strict";
import test from "node:test";

import { clubScheduleNoticeText, newlyAssignedClubGroups } from "./schedule-notice";
import type { ClubGroup } from "./rules";

function group(id: string, trainerSlug: string, title = "Бокс"): ClubGroup {
  return {
    id,
    title,
    starts: ["19:00", "", "20:00", "", "", "", ""],
    trainerSlug,
  };
}

test("a new group with a trainer, or a trainer newly put on a group, is the notice", () => {
  const previous = [group("group-keep", "anna"), group("group-move", "")];
  const next = [
    group("group-keep", "anna"),
    group("group-move", "ivan"),
    group("group-new", "olga", "Йога"),
    group("group-empty", ""),
  ];
  assert.deepEqual(
    newlyAssignedClubGroups(previous, next).map((row) => row.id),
    ["group-move", "group-new"],
  );
});

test("the notice names the club, the group, and the day marks, and asks for nothing", () => {
  const text = clubScheduleNoticeText("Зал на Немиге", group("group-new", "ivan"));
  assert.equal(
    text,
    "Клуб «Зал на Немиге» создал с вами расписание группы «Бокс».\n• Пн 19:00\n• Ср 20:00",
  );
  assert.equal(text.includes("Принять"), false);
  assert.equal(text.includes("подтверд"), false);
});
