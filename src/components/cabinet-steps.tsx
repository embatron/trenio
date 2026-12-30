export type CabinetStep = {
  id: string;
  label: string;
  required?: boolean;
  skippable?: boolean;
};

/** Later tabs stay closed until every earlier required or skippable step is ready. Earlier tabs stay open. */
export function canOpenCabinetStep(
  steps: readonly CabinetStep[],
  targetId: string,
  currentId: string,
  ready: (id: string) => boolean,
) {
  const target = steps.findIndex((step) => step.id === targetId);
  const current = steps.findIndex((step) => step.id === currentId);
  if (target < 0 || current < 0) return false;
  if (target <= current) return true;
  return steps.slice(0, target).every((step) => (!step.required && !step.skippable) || ready(step.id));
}

export function cabinetNextLabel(step: CabinetStep | undefined, filled: boolean) {
  return step?.skippable && !filled ? "Добавить потом" : "Далее";
}

export function CabinetSteps({
  steps,
  current,
  onChange,
  marked = [],
  ready,
}: {
  steps: CabinetStep[];
  current: string;
  onChange: (id: string) => void;
  marked?: readonly string[];
  ready?: (id: string) => boolean;
}) {
  return (
    <div className="cabinet-steps" role="tablist" aria-label="Шаги">
      {steps.map((step, index) => {
        const on = step.id === current;
        const done = marked.includes(step.id);
        const locked = ready ? !canOpenCabinetStep(steps, step.id, current, ready) : false;
        const className =
          [on ? "is-on" : "", done ? "is-done" : ""].filter(Boolean).join(" ") ||
          undefined;
        return (
          <button
            key={step.id}
            type="button"
            role="tab"
            aria-selected={on}
            aria-disabled={locked || undefined}
            disabled={locked}
            className={className}
            onClick={() => {
              if (locked) return;
              onChange(step.id);
            }}
          >
            <span className="cabinet-steps__n">{index + 1}</span>
            <span className={step.required ? "cabinet-steps__label is-required" : "cabinet-steps__label"}>
              {step.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function CabinetStepNav({
  onBack,
  onNext,
  nextLabel = "Далее",
  backLabel = "Назад",
  nextDisabled,
}: {
  onBack?: () => void;
  onNext?: () => void;
  nextLabel?: string;
  backLabel?: string;
  nextDisabled?: boolean;
}) {
  return (
    <div className="cabinet-step-nav">
      {onBack ? (
        <button type="button" className="cabinet-form__ghost" onClick={onBack}>
          {backLabel}
        </button>
      ) : null}
      {onNext ? (
        <button type="button" className="cabinet-form__submit" disabled={nextDisabled} onClick={onNext}>
          {nextLabel}
        </button>
      ) : null}
    </div>
  );
}

export function stepShift(steps: CabinetStep[], current: string, delta: number) {
  const index = steps.findIndex((step) => step.id === current);
  const next = steps[index + delta];
  return next?.id ?? current;
}
