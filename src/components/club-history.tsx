import { useEffect, useState } from "react";

import { listOwnClubHistoryFn } from "@/lib/clubs/functions";
import type { ClubActionView, ClubRevisionView } from "@/lib/clubs/revision-view";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";

const when = new Intl.DateTimeFormat("ru-BY", {
  timeZone: "Europe/Minsk",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatWhen(value: string) {
  return value ? when.format(new Date(value)) : "—";
}

export function ClubHistory({ slug }: { slug: string }) {
  const load = useAuthServerFn(listOwnClubHistoryFn);
  const [revisions, setRevisions] = useState<ClubRevisionView[] | null>(null);
  const [actions, setActions] = useState<ClubActionView[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    void load({ data: { slug } })
      .then((result) => {
        if (!live) return;
        setRevisions(result.revisions);
        setActions(result.actions);
      })
      .catch(() => {
        if (!live) return;
        setError("Историю сейчас не открыть.");
        setRevisions([]);
      });
    return () => {
      live = false;
    };
  }, [load, slug]);

  if (revisions == null) {
    return (
      <div className="trainer-history" role="status">
        <span className="skeleton-line trenio-shimmer" />
        <span className="skeleton-line skeleton-line--short trenio-shimmer" />
        <span className="trenio-shimmer__label">Загрузка истории</span>
      </div>
    );
  }

  return (
    <div className="club-history">
      <p className="cabinet-note">Хранятся последние 200 ревизий карточки. Журнал действий не стирается.</p>
      {error ? <p className="cabinet-form__error">{error}</p> : null}
      <h4 className="club-history__title">Действия</h4>
      {actions.length === 0 ? (
        <p className="cabinet-empty">Действий пока нет.</p>
      ) : (
        <ol className="club-history__actions">
          {actions.map((item) => (
            <li key={item.id}>
              <span className="trainer-history__when">{formatWhen(item.at)}</span>
              <span>{item.actor}</span>
              <span>{item.message}</span>
            </li>
          ))}
        </ol>
      )}
      <h4 className="club-history__title">Ревизии</h4>
      {revisions.length === 0 ? (
        <p className="cabinet-empty">Изменений пока нет.</p>
      ) : (
        <div className="trainer-history">
          {revisions.map((item, index) => (
            <details key={item.id} className="trainer-history__item" open={index === 0}>
              <summary>
                <span className="trainer-history__when">{formatWhen(item.at)}</span>
                <span>{item.actor}</span>
                <span className="trainer-history__meta">{item.sourceLabel}</span>
              </summary>
              <div className="trainer-history__body">
                {item.note ? <p className="trainer-history__note">{item.note}</p> : null}
                {item.changes.map((change) => (
                  <div key={change.key} className="trainer-history__change">
                    <p className="trainer-history__label">{change.label}</p>
                    {change.before ? (
                      <p className={change.long ? "trainer-history__before is-long" : "trainer-history__before"}>
                        <span>Было</span>
                        {change.before}
                      </p>
                    ) : null}
                    <p className={change.long ? "trainer-history__after is-long" : "trainer-history__after"}>
                      <span>Стало</span>
                      {change.after || "—"}
                    </p>
                  </div>
                ))}
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
