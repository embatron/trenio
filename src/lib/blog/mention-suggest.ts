import { blogSlugFromTitle } from "@/lib/blog/document";
import { rankTargets } from "@/lib/catalog/query-flex";

/** A published trainer the writer can mention. The nick is the unique token. */
export type BlogMention = {
  nick: string;
  firstName: string;
  lastName: string;
  avatar: string;
  slug: string;
};

export function blogMentionName(person: Pick<BlogMention, "firstName" | "lastName" | "nick">) {
  const name = [person.firstName, person.lastName]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
  return name || person.nick;
}

/** Up to eight trainers. An empty query lists names. A typed query matches the name or the nick. */
export function suggestBlogMentions(
  query: string,
  people: readonly BlogMention[],
  limit = 8,
) {
  const ordered = [...people].sort((left, right) =>
    blogMentionName(left).localeCompare(blogMentionName(right), "ru"),
  );
  const q = query.trim().toLowerCase();
  if (!q) return ordered.slice(0, limit);
  const byNick = ordered.filter((person) => person.nick.startsWith(q));
  const ranked = rankTargets(q, ordered, (person) => ({
    label: blogMentionName(person),
    aliases: [
      person.nick,
      person.firstName,
      person.lastName,
      blogSlugFromTitle(person.firstName),
      blogSlugFromTitle(person.lastName),
      blogSlugFromTitle(blogMentionName(person)),
    ]
      .map((part) => part.trim())
      .filter(Boolean),
  }));
  const seen = new Set<string>();
  const list: BlogMention[] = [];
  for (const person of [...byNick, ...ranked.map((row) => row.item)]) {
    if (seen.has(person.nick)) continue;
    seen.add(person.nick);
    list.push(person);
    if (list.length >= limit) break;
  }
  return list;
}
