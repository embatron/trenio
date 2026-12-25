import { createContext, useContext, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";

import { useIsMobile } from "@/hooks/use-mobile";

const ClubStepContext = createContext<string | null>(null);

export function ClubStepProvider({ step, children }: { step: string; children: ReactNode }) {
  return <ClubStepContext.Provider value={step}>{children}</ClubStepContext.Provider>;
}

const PLUS = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const FOLD_OPEN = "club-edit-fold-open";

export function ClubAddPlus({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" className="club-add-plus" aria-label={label} disabled={disabled} onClick={onClick}>
      {PLUS}
    </button>
  );
}

export function ClubAddPlusMark() {
  return PLUS;
}

/** Opens the editor block and leaves it open, so the heading plus can still add. */
export function showEditorFold(node: Element) {
  node.closest(".club-edit-fold")?.dispatchEvent(new Event(FOLD_OPEN));
}

export function holdFold(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
  event.stopPropagation();
  showEditorFold(event.currentTarget);
}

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

export function ClubEditorFold({
  id,
  title,
  aside,
  children,
}: {
  id?: string;
  title: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const step = useContext(ClubStepContext);
  const stepped = step !== null;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const shown = stepped || open;

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const show = () => setOpen(true);
    node.addEventListener(FOLD_OPEN, show);
    return () => node.removeEventListener(FOLD_OPEN, show);
  }, []);

  return (
    <section
      ref={ref}
      id={id}
      className={`cabinet-section club-edit-fold${shown ? " is-open" : ""}`}
      hidden={stepped && id !== step}
    >
      <div className="club-edit-fold__bar">
        {stepped ? (
          <h3>{title}</h3>
        ) : (
          <button
            type="button"
            className="club-edit-fold__toggle"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            <h3>{title}</h3>
          </button>
        )}
        {aside}
        {stepped ? null : (
          <button
            type="button"
            className="club-edit-fold__mark"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => setOpen((value) => !value)}
          >
            <svg className="club-fold__chevron" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        )}
      </div>
      <div className="club-edit-fold__body" hidden={!shown}>
        {children}
      </div>
    </section>
  );
}
