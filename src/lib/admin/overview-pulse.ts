import {
  addDays,
  countCreatedBetween,
  minskDayStart,
  periodSpans,
  type TrainerViewPeriod,
  type TrainerViewStats,
} from "@/lib/catalog/trainer-periods";

export type DailyVisits = {
  profileId: string;
  day: string;
  total: number;
};

export type VisitLeader = {
  profileId: string;
  visits: number;
};

export type VisitLeaderPeriod = {
  /** Every card that shares the highest visit count. Empty when nobody came. */
  leaders: VisitLeader[];
  visits: number;
  /** Highest visit count in the previous span. */
  previous: number;
};

type Span = { start: string; end: string };

function totalsBetween(rows: DailyVisits[], span: Span) {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.day < span.start || row.day > span.end || row.total <= 0) continue;
    totals.set(row.profileId, (totals.get(row.profileId) ?? 0) + row.total);
  }
  return totals;
}

function pickLeaders(totals: Map<string, number>): VisitLeader[] {
  let best = 0;
  for (const visits of totals.values()) {
    if (visits > best) best = visits;
  }
  if (best <= 0) return [];
  const leaders: VisitLeader[] = [];
  for (const [profileId, visits] of totals) {
    if (visits === best) leaders.push({ profileId, visits });
  }
  leaders.sort((a, b) => a.profileId.localeCompare(b.profileId));
  return leaders;
}

function leaderPeriod(rows: DailyVisits[], current: Span, previous: Span): VisitLeaderPeriod {
  const leaders = pickLeaders(totalsBetween(rows, current));
  const previousLeaders = pickLeaders(totalsBetween(rows, previous));
  return {
    leaders,
    visits: leaders[0]?.visits ?? 0,
    previous: previousLeaders[0]?.visits ?? 0,
  };
}

/** Who had the most profile visits in each Minsk span. A tie keeps every card on that count. */
export function visitLeaderPulse(rows: DailyVisits[], today: string) {
  const spans = periodSpans(today);
  return {
    day: leaderPeriod(rows, spans.day.current, spans.day.previous),
    week: leaderPeriod(rows, spans.week.current, spans.week.previous),
    month: leaderPeriod(rows, spans.month.current, spans.month.previous),
  };
}

function countedPeriod(pick: (span: Span) => number, current: Span, previous: Span) {
  return { current: pick(current), previous: pick(previous) };
}

/** How many events fell in the current and previous Minsk spans. */
export function countPulse(times: number[], today: string): TrainerViewStats {
  const spans = periodSpans(today);
  const pick = (span: Span) => countCreatedBetween(times, span.start, span.end);
  return {
    day: countedPeriod(pick, spans.day.current, spans.day.previous),
    week: countedPeriod(pick, spans.week.current, spans.week.previous),
    month: countedPeriod(pick, spans.month.current, spans.month.previous),
  };
}

export type MessageParty = {
  id: string;
  name: string;
  kind: "public" | "trainer" | "account";
  slug: string;
};

export type DirectedMessage = {
  id: number;
  at: number;
  from: MessageParty;
  to: MessageParty;
};

export type MessageFace = {
  id: string;
  name: string;
};

export type MessageCard = {
  ownerUserId: string | null;
  slug: string;
  name: string;
  published: boolean;
};

export type MessageEnd = {
  id: number;
  at: number;
  senderId: string;
  clientId: string;
  card: MessageCard;
};

export type DirectedPeriod = TrainerViewPeriod & {
  /** Messages in the current span, newest first. One row per message id. */
  items: DirectedMessage[];
};

function betterCard(current: MessageCard | undefined, next: MessageCard) {
  if (!current) return next;
  if (next.published !== current.published) return next.published ? next : current;
  const byName = next.name.localeCompare(current.name, "ru");
  if (byName !== 0) return byName < 0 ? next : current;
  return next.slug < current.slug ? next : current;
}

function bestOwned(cards: MessageCard[] | undefined, exceptSlug: string) {
  let best: MessageCard | undefined;
  for (const card of cards ?? []) {
    if (!card.slug || card.slug === exceptSlug) continue;
    best = betterCard(best, card);
  }
  return best;
}

function cardParty(card: MessageCard): MessageParty {
  return {
    id: card.ownerUserId ?? "",
    name: card.name || card.slug || "Тренер",
    kind: card.published ? "public" : "trainer",
    slug: card.slug,
  };
}

function accountParty(
  userId: string,
  accounts: Map<string, MessageFace>,
  owned: Map<string, MessageCard[]>,
  exceptSlug: string,
): MessageParty {
  const card = bestOwned(owned.get(userId), exceptSlug);
  if (card) return cardParty(card);
  return {
    id: userId,
    name: accounts.get(userId)?.name || "Пользователь",
    kind: "account",
    slug: "",
  };
}

/** Sender and addressee of each message. A trainer is named by the card, a plain user by the account. */
export function messageEnds(
  rows: MessageEnd[],
  accounts: Map<string, MessageFace>,
  owned: Map<string, MessageCard[]>,
): DirectedMessage[] {
  return rows.map((row) => {
    const trainer = cardParty(row.card);
    const client = accountParty(row.clientId, accounts, owned, row.card.slug);
    if (row.card.ownerUserId && row.senderId === row.card.ownerUserId && row.senderId !== row.clientId) {
      return { id: row.id, at: row.at, from: trainer, to: client };
    }
    if (row.senderId === row.clientId) {
      return { id: row.id, at: row.at, from: client, to: trainer };
    }
    return {
      id: row.id,
      at: row.at,
      from: accountParty(row.senderId, accounts, owned, row.card.slug),
      to: trainer,
    };
  });
}

/** How many different message ids fell in each span, and who wrote each one in the current span. */
export function messageDirectionPulse(rows: DirectedMessage[], today: string) {
  const spans = periodSpans(today);
  const unique = new Map<number, DirectedMessage>();
  for (const row of rows) {
    if (!unique.has(row.id)) unique.set(row.id, row);
  }
  const list = [...unique.values()];
  const pick = (span: Span) => {
    const from = minskDayStart(span.start);
    const to = minskDayStart(addDays(span.end, 1));
    return list.filter((row) => row.at >= from && row.at < to);
  };
  const period = (current: Span, previous: Span): DirectedPeriod => {
    const items = pick(current).sort((a, b) => b.at - a.at || b.id - a.id);
    return { current: items.length, previous: pick(previous).length, items };
  };
  return {
    day: period(spans.day.current, spans.day.previous),
    week: period(spans.week.current, spans.week.previous),
    month: period(spans.month.current, spans.month.previous),
  };
}

/** How many different ids appeared in each span. A repeat in the same span counts once. */
export function distinctPulse(events: Array<{ id: string; at: number }>, today: string): TrainerViewStats {
  const spans = periodSpans(today);
  const pick = (span: Span) => {
    const from = minskDayStart(span.start);
    const to = minskDayStart(addDays(span.end, 1));
    const ids = new Set<string>();
    for (const event of events) {
      if (event.id && event.at >= from && event.at < to) ids.add(event.id);
    }
    return ids.size;
  };
  return {
    day: countedPeriod(pick, spans.day.current, spans.day.previous),
    week: countedPeriod(pick, spans.week.current, spans.week.previous),
    month: countedPeriod(pick, spans.month.current, spans.month.previous),
  };
}
