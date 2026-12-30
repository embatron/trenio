export type WelcomeStaffStatus = "new" | "done" | "rejected";

export type WelcomeTrainerStatus = "draft" | "published" | "hidden" | "archived" | "declined";

/** A new application stays on the open tab only while there is no card, or the card is still a draft. */
export function welcomeIsOpen(row: {
  staffStatus: WelcomeStaffStatus;
  trainerStatus: WelcomeTrainerStatus | null;
}) {
  if (row.staffStatus !== "new") return false;
  return row.trainerStatus == null || row.trainerStatus === "draft";
}
