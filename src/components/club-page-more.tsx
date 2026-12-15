import { useState, type ReactNode } from "react";

/** First screen, and each later step, on the club page. */
export const CLUB_PAGE_SIZE = 6;

export const CLUB_PAGE_MORE_CSS = `
.club-page-rest { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.55s cubic-bezier(0.16, 1, 0.3, 1); }
.club-page-rest.is-open { grid-template-rows: 1fr; }
.club-page-rest__inner { min-height: 0; overflow: hidden; }
.club-page-rest.is-open .club-page-rest__inner { padding-top: 12px; }
.club-page-rest.is-open .club-page-in { animation: club-page-in 0.48s cubic-bezier(0.16, 1, 0.3, 1) both; }
.club-page-more { display: flex; width: max-content; align-items: center; justify-content: center; min-height: 44px; margin: 14px auto 0; padding: 0 18px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 15px; font-weight: var(--fw-title); cursor: pointer; transition: background 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease, max-height 0.35s ease, margin 0.35s ease, padding 0.35s ease, opacity 0.25s ease; }
.club-page-more:hover, .club-page-more:focus-visible { background: var(--primary-dark); color: #fff; box-shadow: 0 10px 22px rgba(var(--primary-rgb), 0.28); transform: translateY(-1px); }
.club-page-more:active { transform: translateY(0) scale(0.98); }
.club-page-more:focus-visible { outline: 2px solid var(--primary-dark); outline-offset: 2px; }
.club-page-more.is-done { max-height: 0; min-height: 0; margin-top: 0; padding-top: 0; padding-bottom: 0; opacity: 0; overflow: hidden; pointer-events: none; }
@keyframes club-page-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .club-page-rest, .club-page-more { transition: none; }
  .club-page-rest.is-open .club-page-in { animation: none; }
  .club-page-more:hover, .club-page-more:active { transform: none; }
}
`;

function pagesAfterFirst<T>(items: T[]): T[][] {
  const pages: T[][] = [];
  for (let index = CLUB_PAGE_SIZE; index < items.length; index += CLUB_PAGE_SIZE) {
    pages.push(items.slice(index, index + CLUB_PAGE_SIZE));
  }
  return pages;
}

/** Shows the first six, then each «Показать ещё» eases in the next six. */
export function ClubPageMore<T>({
  items,
  className,
  as: Tag = "div",
  render,
}: {
  items: T[];
  className: string;
  as?: "div" | "ul";
  render: (item: T, index: number, delay?: string) => ReactNode;
}) {
  const [opened, setOpened] = useState(0);
  const first = items.slice(0, CLUB_PAGE_SIZE);
  const rest = pagesAfterFirst(items);
  const done = rest.length > 0 && opened >= rest.length;

  return (
    <>
      <Tag className={className}>
        {first.map((item, index) => render(item, index))}
      </Tag>
      {rest.map((page, pageIndex) => {
        const open = pageIndex < opened;
        const start = CLUB_PAGE_SIZE + pageIndex * CLUB_PAGE_SIZE;
        return (
          <div key={start} className={open ? "club-page-rest is-open" : "club-page-rest"}>
            <Tag className={`club-page-rest__inner ${className}`}>
              {page.map((item, index) =>
                render(item, start + index, open ? `${Math.min(index, 8) * 45}ms` : undefined),
              )}
            </Tag>
          </div>
        );
      })}
      {rest.length > 0 ? (
        <button
          type="button"
          className={done ? "club-page-more is-done" : "club-page-more"}
          disabled={done}
          aria-hidden={done}
          onClick={() => setOpened((count) => Math.min(count + 1, rest.length))}
        >
          Показать ещё
        </button>
      ) : null}
    </>
  );
}
