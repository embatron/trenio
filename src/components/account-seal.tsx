import { ConfirmStar } from "@/components/confirm-star";

/** Multi-point star with a check. Blue when the account is confirmed and the card is verified. */
export function AccountSeal({ trusted, className }: { trusted: boolean; className?: string }) {
  const label = trusted ? "Аккаунт подтверждён" : "Аккаунт не подтверждён";
  return (
    <span
      className={`account-seal${trusted ? " is-ready" : ""}${className ? ` ${className}` : ""}`}
      title={label}
      role="img"
      aria-label={label}
    >
      <ConfirmStar checkClass="account-seal__check" />
    </span>
  );
}
