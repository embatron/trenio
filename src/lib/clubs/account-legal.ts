/** Legal identity of a club account. One set covers every club of that owner. */

export const CLUB_LEGAL_FORMS = [
  { id: "", label: "Не указано" },
  { id: "ip", label: "ИП" },
  { id: "ooo", label: "ООО" },
  { id: "chup", label: "ЧУП" },
  { id: "other", label: "Иное" },
] as const;

export type ClubLegalForm = (typeof CLUB_LEGAL_FORMS)[number]["id"];

export type ClubAccountLegal = {
  form: ClubLegalForm;
  name: string;
  unp: string;
  address: string;
  requisites: string;
};

export const CLUB_REQUISITES_MAX = 1000;

const FORM_IDS = new Set<string>(CLUB_LEGAL_FORMS.map((item) => item.id));
const UNP = /^\d{9}$/;

export function emptyClubAccountLegal(): ClubAccountLegal {
  return { form: "", name: "", unp: "", address: "", requisites: "" };
}

export function isClubLegalForm(value: string): value is ClubLegalForm {
  return FORM_IDS.has(value);
}

/** Trim and keep only the stored shape. Throws a Russian message when the UNP is not 9 digits. */
export function parseClubAccountLegal(input: {
  form?: string | null;
  name?: string | null;
  unp?: string | null;
  address?: string | null;
  requisites?: string | null;
}): ClubAccountLegal {
  const formRaw = (input.form ?? "").trim();
  if (!isClubLegalForm(formRaw)) {
    throw new Error("Выберите форму: ИП, ООО, ЧУП или иное.");
  }
  const name = (input.name ?? "").trim().slice(0, 240);
  const address = (input.address ?? "").trim().slice(0, 240);
  const requisites = (input.requisites ?? "").trim().slice(0, CLUB_REQUISITES_MAX);
  const unp = (input.unp ?? "").replace(/\s+/g, "");
  if (unp && !UNP.test(unp)) {
    throw new Error("УНП — 9 цифр.");
  }
  return { form: formRaw, name, unp, address, requisites };
}

export function clubAccountLegalKeys(value: ClubAccountLegal): string[] {
  const keys: string[] = [];
  if (value.form) keys.push("form");
  if (value.name) keys.push("name");
  if (value.unp) keys.push("unp");
  if (value.address) keys.push("address");
  if (value.requisites) keys.push("requisites");
  return keys;
}
