/** A loaded page block stays on screen and refreshes quietly. */

/** Fresh enough to skip a refetch that would swap the grid for a placeholder. */
export const BLOCK_STALE_MS = 60_000;

/** Keep an unused block so opening it again paints the same grid at once. */
export const BLOCK_GC_MS = 5 * 60_000;
