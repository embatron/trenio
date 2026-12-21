import { ConfirmStar } from "@/components/confirm-star";

/** Multi-point star with a check, on a club logo. Blue when the owner confirmed the account, otherwise gray. */
export function ClubSeal({ trusted, className }: { trusted: boolean; className?: string }) {
  const label = trusted ? "Профиль подтверждён" : "Профиль не подтверждён";
  return (
    <span
      className={`club-seal${trusted ? " is-ready" : ""}${className ? ` ${className}` : ""}`}
      title={label}
      role="img"
      aria-label={label}
    >
      <ConfirmStar checkClass="club-seal__check" />
    </span>
  );
}
