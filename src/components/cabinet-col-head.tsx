import type { ReactNode } from "react";

import { CabinetMark, type CabinetIcon } from "@/components/cabinet-mark";
import { tableStatSortLabel, type TableStatKey, type TableStatSort } from "@/lib/clubs/table-sort";

/** Short label for an icon. Hidden until hover or keyboard focus. */
export function CabinetTip({ label }: { label: string }) {
  return (
    <span className="cabinet-tip__text" role="tooltip">
      {label}
    </span>
  );
}

/** Table heading as a line icon. The words stay in the tooltip and in the accessible name. */
export function CabinetColHead({
  label,
  icon,
  sortKey,
  sort,
  onSort,
}: {
  label: string;
  icon: CabinetIcon;
  sortKey?: TableStatKey;
  sort?: TableStatSort;
  onSort?: (key: TableStatKey) => void;
}) {
  const active = Boolean(sortKey && sort?.key === sortKey);
  const name = sortKey && onSort ? tableStatSortLabel(label, sort ?? null, sortKey) : label;
  const body = (
    <>
      <CabinetMark icon={icon} />
      <span className="cabinet-tip__text" role="tooltip">
        {label}
      </span>
    </>
  );
  if (!sortKey || !onSort) {
    return (
      <span className="cabinet-col-head cabinet-tip" tabIndex={0} aria-label={label}>
        {body}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`cabinet-col-head cabinet-col-head--sort cabinet-tip${active ? " is-sorted" : ""}`}
      aria-label={name}
      onClick={() => onSort(sortKey)}
    >
      {body}
    </button>
  );
}

/** 44px table action. The words stay in the tooltip and in the accessible name. */
export function CabinetIconBtn({
  label,
  children,
  tone,
  disabled,
  type = "button",
  onClick,
}: {
  label: string;
  children: ReactNode;
  tone?: "approve" | "reject";
  disabled?: boolean;
  type?: "button" | "submit";
  onClick?: () => void;
}) {
  const toneClass = tone ? ` cabinet-icon-btn--${tone}` : "";
  return (
    <button
      type={type}
      className={`cabinet-icon-btn cabinet-tip${toneClass}`}
      disabled={disabled}
      aria-label={label}
      onClick={onClick}
    >
      {children}
      <CabinetTip label={label} />
    </button>
  );
}

/** Week figure with the same mark as the column heading. */
export function CabinetStatValue({
  icon,
  value,
}: {
  icon: CabinetIcon;
  value: number | string;
}) {
  return (
    <span className="cabinet-stat-value">
      <CabinetMark icon={icon} />
      <span>{value}</span>
    </span>
  );
}
