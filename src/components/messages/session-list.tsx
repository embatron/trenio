import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";

import { CabinetOpenMark } from "@/components/cabinet";
import { listMySessionsFn } from "@/lib/messages/functions";
import type { SessionListItem } from "@/lib/messages/session-service";

const when = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Minsk",
});

function timesOf(item: SessionListItem) {
  if (item.chosenLabel) return item.chosenLabel;
  return item.slots.map((slot) => slot.label).join(", ");
}

function relation(item: SessionListItem) {
  const where = item.place ? `, ${item.place}` : "";
  if (item.direction === "in") return `К вам${where}`;
  return item.cardKind === "club" ? `К клубу${where}` : `К тренеру${where}`;
}

function Rows({ items, empty }: { items: SessionListItem[]; empty: string }) {
  if (items.length === 0) return <p className="cabinet-empty">{empty}</p>;
  return (
    <div>
      {items.map((item) => (
        <div className="cabinet-row" key={item.id}>
          <div>
            {item.direction === "out" && item.trainerSlug && item.cardKind === "club" ? (
              <Link
                className="cabinet-id__line"
                to="/clubs/$slug"
                params={{ slug: item.trainerSlug }}
                target="_blank"
                rel="noreferrer"
                title="Открыть страницу клуба"
              >
                <strong>{item.trainerName}</strong>
                <CabinetOpenMark />
              </Link>
            ) : item.direction === "out" && item.trainerSlug ? (
              <Link
                className="cabinet-id__line"
                to="/trainers/$slug"
                params={{ slug: item.trainerSlug }}
                search={{ src: "catalog" }}
                target="_blank"
                rel="noreferrer"
                title="Открыть страницу тренера"
              >
                <strong>{item.trainerName}</strong>
                <CabinetOpenMark />
              </Link>
            ) : (
              <strong>{item.direction === "in" ? item.clientName : item.trainerName}</strong>
            )}
            <span>{relation(item)}</span>
            {item.aboutName ? <span>К тренеру {item.aboutName}</span> : null}
            <span>{timesOf(item)}</span>
            <span className={`session-list__status is-${item.status}${item.yours ? " is-yours" : ""}`}>{item.waitLabel}</span>
            <a className="cabinet-name-link" href={item.href}>Открыть диалог</a>
          </div>
          <time dateTime={item.updatedAt}>{when.format(new Date(item.updatedAt))}</time>
        </div>
      ))}
    </div>
  );
}

export function SessionList({ heading, tabs = false }: { heading: string; tabs?: boolean }) {
  const list = useServerFn(listMySessionsFn);
  const query = useQuery({
    queryKey: ["my-sessions"],
    queryFn: () => list({ data: {} }),
  });
  const [tab, setTab] = useState<"in" | "out" | null>(null);
  const items = query.data;
  const incoming = items?.filter((item) => item.direction === "in") ?? [];
  const outgoing = items?.filter((item) => item.direction === "out") ?? [];
  const openTab = tab ?? (incoming.length === 0 && outgoing.length > 0 ? "out" : "in");
  const shown = openTab === "in" ? incoming : outgoing;

  return (
    <article className="cabinet-card">
      <h2>{heading}</h2>
      {tabs && items ? (
        <div className="cabinet-tabs" role="tablist" aria-label="Записи">
          <button type="button" role="tab" aria-selected={openTab === "in"} onClick={() => setTab("in")}>
            Записались ко мне
            <span className="cabinet-tab__count">{incoming.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={openTab === "out"} onClick={() => setTab("out")}>
            Мои записи к тренерам и клубам
            <span className="cabinet-tab__count">{outgoing.length}</span>
          </button>
        </div>
      ) : null}
      {query.isPending && !items ? <p className="cabinet-empty" role="status">Загрузка…</p> : null}
      {query.isError ? <p className="cabinet-empty">Не удалось загрузить записи.</p> : null}
      {items && !tabs ? <Rows items={items} empty="Вы ещё не записывались к тренерам и клубам." /> : null}
      {items && tabs ? (
        <Rows
          items={shown}
          empty={openTab === "in" ? "Пока к вам никто не записывался." : "Вы ещё не записывались к другим тренерам и клубам."}
        />
      ) : null}
    </article>
  );
}
