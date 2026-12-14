/** A pending letter keeps the later deadline. A due or missing one takes the new delay. */
export function keptLetterDelayMs(existingDueMs: number | null, now: number, requestedDelayMs: number): number {
  const requestedDue = now + requestedDelayMs;
  if (existingDueMs == null || existingDueMs <= now) return requestedDelayMs;
  return Math.max(existingDueMs, requestedDue) - now;
}
