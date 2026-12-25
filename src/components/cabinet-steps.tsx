export type CabinetStep = {
  id: string;
  label: string;
};

export function CabinetSteps({
  steps,
  current,
  onChange,
}: {
  steps: CabinetStep[];
  current: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="cabinet-steps" role="tablist" aria-label="Шаги">
      {steps.map((step, index) => {
        const on = step.id === current;
        return (
          <button
            key={step.id}
            type="button"
            role="tab"
            aria-selected={on}
            className={on ? "is-on" : undefined}
            onClick={() => onChange(step.id)}
          >
            <span className="cabinet-steps__n">{index + 1}</span>
            <span>{step.label}</span>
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
