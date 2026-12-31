import { ConfirmStar } from "@/components/confirm-star";
import { CabinetTip } from "@/components/cabinet-col-head";

/** Multi-point star with a check. Blue when the account is confirmed and the card is verified. */
export function AccountSeal({
  trusted,
  className,
  tip = false,
}: {
  trusted: boolean;
  className?: string;
  /** Cabinet tables use the shared tooltip. Public cards keep the native title. */
  tip?: boolean;
}) {
  const label = trusted ? "Аккаунт подтверждён" : "Аккаунт не подтверждён";
  return (
    <span
      className={`account-seal${trusted ? " is-ready" : ""}${tip ? " cabinet-tip" : ""}${className ? ` ${className}` : ""}`}
      title={tip ? undefined : label}
      role="img"
      aria-label={label}
      tabIndex={tip ? 0 : undefined}
    >
      <ConfirmStar checkClass="account-seal__check" />
      {tip ? <CabinetTip label={label} /> : null}
    </span>
  );
}
