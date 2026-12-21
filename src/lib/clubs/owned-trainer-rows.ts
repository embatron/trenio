export type ClubOwnedTrainer = {
  slug: string;
  name: string;
  headline: string;
  city: string;
  status: string;
  clubName: string;
  clubSlug: string;
};

/** One card stays one row when the same trainer stands on several halls. */
export function uniqueOwnedTrainers(rows: ClubOwnedTrainer[]): ClubOwnedTrainer[] {
  const order: string[] = [];
  const bySlug = new Map<string, ClubOwnedTrainer & { halls: string[] }>();
  for (const row of rows) {
    const current = bySlug.get(row.slug);
    if (!current) {
      order.push(row.slug);
      bySlug.set(row.slug, { ...row, halls: [row.clubName] });
      continue;
    }
    if (!current.halls.includes(row.clubName)) current.halls.push(row.clubName);
  }
  return order.map((slug) => {
    const row = bySlug.get(slug);
    if (!row) throw new Error("trainer row");
    const { halls, ...rest } = row;
    return { ...rest, clubName: halls.join(", ") };
  });
}
