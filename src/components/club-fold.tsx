import { useEffect, useState, type ReactNode } from "react";

import { useIsMobile } from "@/hooks/use-mobile";

/** Opens a club section when the page nav asks for it. The list itself stays in the parent. */
export function ClubFold({
  id,
  titleId,
  title,
  className,
  head,
  lead,
  after,
  children,
}: {
  id: string;
  titleId: string;
  title: string;
  className: string;
  head?: ReactNode;
  lead?: ReactNode;
  after?: ReactNode;
  children: ReactNode;
}) {
  const narrow = useIsMobile();
  const [open, setOpen] = useState(false);
  const panelId = `${id}-panel`;

  useEffect(() => {
    const openFor = (next: string) => {
      if (next === id) setOpen(true);
    };
    const onFold = (event: Event) => {
      const next = (event as CustomEvent<string>).detail;
      if (typeof next === "string") openFor(next);
    };
    const onHash = () => openFor(window.location.hash.replace(/^#/, ""));
    onHash();
    window.addEventListener("trenio-club-fold", onFold);
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("trenio-club-fold", onFold);
      window.removeEventListener("hashchange", onHash);
    };
  }, [id]);

  return (
    <section id={id} className={`${className} club-fold${open ? " is-open" : ""}`} aria-labelledby={titleId}>
      <div className={head ? "club-fold__head club-fold__head--split" : "club-fold__head"}>
        <h2 id={titleId} className="club-fold__title">
          <button
            type="button"
            className="club-fold__toggle"
            aria-expanded={narrow ? open : undefined}
            aria-controls={narrow ? panelId : undefined}
            tabIndex={narrow ? 0 : -1}
            onClick={() => {
              if (narrow) setOpen((value) => !value);
            }}
          >
            <span>{title}</span>
            <svg className="club-fold__chevron" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        </h2>
        {head}
      </div>
      {lead}
      <div id={panelId} className="club-fold__body">
        <div className="club-fold__inner" inert={narrow && !open ? true : undefined}>
          {children}
        </div>
      </div>
      {after}
    </section>
  );
}
