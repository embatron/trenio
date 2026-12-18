import entity from "./entity.json";
import { clubPromotionActive } from "./plan";

export type ClubWriter = "owner" | "manager" | "editor" | "staff";

export type ClubEntityField = {
  key: string;
  label: string;
  column: string;
  public: boolean;
  writers: ClubWriter[];
  required: boolean;
  paid?: boolean;
};

export type TrainerAffiliation = "club" | "independent";

type ClubEntityFile = {
  paid: { stored: string; values: ["paid", "unpaid"]; writers: ["staff"]; rule: string };
  trainerAffiliation: {
    values: Array<{ id: TrainerAffiliation; label: string; when: string }>;
    rule: string;
  };
  card: ClubEntityField[];
  legal: ClubEntityField[];
};

export const CLUB_ENTITY = entity as ClubEntityFile;

/** Paid while the inclusive date covers today in Europe/Minsk. The date is the status. */
export function clubPaid(until: string | null | undefined): "paid" | "unpaid" {
  return clubPromotionActive(until) ? "paid" : "unpaid";
}

/** A trainer the club created, or a trainer who keeps their own card. */
export function trainerAffiliation(createdSource: string): TrainerAffiliation {
  return createdSource === "branch_created" ? "club" : "independent";
}

export function trainerAffiliationLabel(createdSource: string): string {
  const id = trainerAffiliation(createdSource);
  return CLUB_ENTITY.trainerAffiliation.values.find((item) => item.id === id)?.label ?? "";
}

export function clubFieldsFor(writer: ClubWriter): ClubEntityField[] {
  const seen = new Set<string>();
  const fields: ClubEntityField[] = [];
  for (const field of [...CLUB_ENTITY.card, ...CLUB_ENTITY.legal]) {
    if (seen.has(field.key) || !field.writers.includes(writer)) continue;
    seen.add(field.key);
    fields.push(field);
  }
  return fields;
}

export function clubMayWrite(writer: ClubWriter, key: string): boolean {
  return clubFieldsFor(writer).some((field) => field.key === key);
}

/** One amenity per line, at most twenty, each at most 80 characters. */
export function clubAmenityList(raw: string): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const part of raw.split(/\n+/)) {
    const item = part.trim().slice(0, 80);
    const key = item.toLocaleLowerCase("ru");
    if (!item || seen.has(key)) continue;
    seen.add(key);
    list.push(item);
    if (list.length === 20) break;
  }
  return list;
}
