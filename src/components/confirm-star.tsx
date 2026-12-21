const STAR =
  "M12.00,0.80L13.66,5.82L17.60,2.30L16.53,7.47L21.70,6.40L18.18,10.34L23.20,12.00L18.18,13.66L21.70,17.60L16.53,16.53L17.60,21.70L13.66,18.18L12.00,23.20L10.34,18.18L6.40,21.70L7.47,16.53L2.30,17.60L5.82,13.66L0.80,12.00L5.82,10.34L2.30,6.40L7.47,7.47L6.40,2.30L10.34,5.82Z";

/** Multi-point star with a check. The parent sets the blue or gray color. */
export function ConfirmStar({ checkClass }: { checkClass: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={STAR} />
      <path className={checkClass} d="M8.7 12.15 11.15 14.7 15.7 9.2" />
    </svg>
  );
}
