import type { ReactNode } from "react";

export function SiteFaq({
  items,
  narrow,
  className,
}: {
  items: Array<{ id?: string; q: string; a: ReactNode }>;
  narrow?: boolean;
  className?: string;
}) {
  const grid = narrow ? "faq-grid faq-grid--narrow" : "faq-grid";
  return (
    <div className={className ? `${grid} ${className}` : grid}>
      {items.map((item) => (
        <details key={item.id ?? item.q} className="faq-item">
          <summary>
            {item.q}
            <span className="faq-item__icon" aria-hidden="true">
              +
            </span>
          </summary>
          <div className="faq-item__body">{item.a}</div>
        </details>
      ))}
    </div>
  );
}
