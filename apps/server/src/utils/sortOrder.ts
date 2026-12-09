/**
 * Fractional indexing for the live queue.
 *
 * Reordering a list by renumbering every row on every move does not scale
 * well under concurrent operator actions and is more DB writes than we
 * need. Instead each queue entry gets a float `sortOrder`; to move an item
 * we only ever touch that one row, setting its sortOrder to a value between
 * its new neighbors.
 *
 * Gaps start large (1000) so there is plenty of room to insert between any
 * two entries many times over before floating point precision becomes a
 * concern. If a queue is reordered so many times in one night that entries
 * converge, `nextAppendOrder` still works (it only looks at the max), and a
 * full renumber (not implemented here, noted for Phase 2) would be a single
 * cheap maintenance job if it were ever needed.
 */

const INITIAL_GAP = 1000;

export function nextAppendOrder(currentMax: number | null): number {
  if (currentMax === null) return INITIAL_GAP;
  return currentMax + INITIAL_GAP;
}

/** Returns a sortOrder strictly between `before` and `after` (either may be null = unbounded). */
export function between(before: number | null, after: number | null): number {
  if (before === null && after === null) return INITIAL_GAP;
  if (before === null) return (after as number) - INITIAL_GAP;
  if (after === null) return before + INITIAL_GAP;
  return before + (after - before) / 2;
}
