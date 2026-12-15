/** A cancelled request, or a page that is already leaving, is not an outage. */
export function reportableFetchFailure(error: unknown, leaving: boolean): boolean {
  if (leaving) return false;
  return !isAbortError(error);
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}
