/** How many post-images one club card keeps. Older rows are deleted in the same write. */
export const CLUB_REVISION_KEEP = 200;

export type ClubRevisionChange = {
  key: string;
  label: string;
  before: string;
  after: string;
  long: boolean;
};

export type ClubRevisionView = {
  id: number;
  at: string;
  source: string;
  sourceLabel: string;
  actor: string;
  kind: "create" | "update" | "baseline";
  note: string;
  changes: ClubRevisionChange[];
};

export type ClubActionView = {
  id: number;
  at: string;
  actor: string;
  message: string;
  action: string;
};
