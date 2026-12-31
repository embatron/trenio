export type ClubOwnedTrainer = {
  slug: string;
  name: string;
  firstName?: string;
  lastName?: string;
  /** Blue seal: the card is verified and the owner confirmed a mailbox or a Belarus mobile. */
  trusted?: boolean;
  photo: string;
  headline: string;
  city: string;
  status: string;
  clubName: string;
  /** Halls of this card, one name each. The table lists them. */
  clubNames?: string[];
  clubSlug: string;
  /** `club` is a card this club created. `independent` is an SM trainer. */
  kind?: "club" | "independent";
  /** `pending` waits for the trainer. `active` is already on the club page. */
  linkStatus?: "pending" | "active";
};

/** One card stays one row when the same trainer stands on several halls. */
export function uniqueOwnedTrainers(rows: ClubOwnedTrainer[]): ClubOwnedTrainer[] {
  const order: string[] = [];
  const bySlug = new Map<string, ClubOwnedTrainer & { halls: string[] }>();
  for (const row of rows) {
    const current = bySlug.get(row.slug);
    if (!current) {
      order.push(row.slug);
      bySlug.set(row.slug, { ...row, halls: row.clubName ? [row.clubName] : [] });
      continue;
    }
    if (row.clubName && !current.halls.includes(row.clubName)) current.halls.push(row.clubName);
    if (!current.clubSlug && row.clubSlug) current.clubSlug = row.clubSlug;
  }
  return order.map((slug) => {
    const row = bySlug.get(slug);
    if (!row) throw new Error("trainer row");
    const { halls, ...rest } = row;
    return { ...rest, clubName: halls.join(", "), clubNames: halls };
  });
}
