import type { CatalogSeek } from "@/lib/catalog/catalog-seek";

const CSS = `
.seek-switch { display: flex; flex-wrap: wrap; align-items: center; column-gap: 0.28em; row-gap: 2px; }
.seek-switch--display { justify-content: center; width: 100%; }
.seek-switch--line {
  justify-content: flex-start; margin: 0 0 8px;
  font-size: 22px; line-height: 1.15; letter-spacing: -0.03em; font-weight: var(--fw-heading); color: var(--dark);
}
.seek-switch__picks { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.42em; }
.seek-switch__pick {
  border: 0; margin: 0; padding: 0 2px; min-height: 44px; background: transparent;
  font: inherit; letter-spacing: inherit; line-height: inherit; color: var(--muted); opacity: 0.5; cursor: pointer;
  text-decoration-line: underline; text-decoration-color: transparent; text-decoration-thickness: 0.07em; text-underline-offset: 0.14em;
}
.seek-switch__pick.is-active { color: var(--primary); text-decoration-color: currentColor; opacity: 1; }
.seek-switch__pick:hover { color: var(--primary); opacity: 1; }
.seek-switch__pick:focus-visible { outline: 2px solid var(--primary); outline-offset: 4px; border-radius: 6px; }
@media (max-width: 767px) {
  .seek-switch--line { font-size: 18px; }
}
`;

export function CatalogSeekSwitch({
  mode,
  onChange,
  variant = "line",
}: {
  mode: CatalogSeek;
  onChange: (mode: CatalogSeek) => void;
  variant?: "display" | "line";
}) {
  const show = variant === "line";
  return (
    <>
      <style>{CSS}</style>
      <span className={`seek-switch seek-switch--${variant}`} role="group" aria-label={show ? "Что показать" : "Что ищем"}>
      <span>{show ? "Показать:" : "Я ищу"}</span>
      <span className="seek-switch__picks">
        <button
          type="button"
          className={`seek-switch__pick${mode === "trainer" ? " is-active" : ""}`}
          aria-pressed={mode === "trainer"}
          onClick={() => onChange("trainer")}
        >
          {show ? "тренеры" : "тренера"}
        </button>
        <button
          type="button"
          className={`seek-switch__pick${mode === "club" ? " is-active" : ""}`}
          aria-pressed={mode === "club"}
          onClick={() => onChange("club")}
        >
          {show ? "клубы, секции, школы" : "клуб"}
        </button>
      </span>
    </span>
    </>
  );
}
