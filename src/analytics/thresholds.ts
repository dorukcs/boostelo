/**
 * The site's evidence thresholds, shared so every page grades the same way.
 *
 * Clear (Strength/Weakness): the 90% interval leaves out the comparison (|z| ≥ 1.645).
 * Slight (Slightly better/worse): |z| ≥ 1 (p < 0.32) and a gap big enough to matter.
 * The owner chose these over 95% and 1.15 so fewer findings read "No clear difference";
 * the pages say a slight finding is an early sign, not settled.
 */
export const CLEAR_Z = 1.645
export const CLEAR_LEVEL = '90%'
export const LEAN_Z = 1

/**
 * Score gaps (points per game, 0…1) of at least this size read "slightly better/worse" whenever
 * there's enough data, whatever the z-test says: the owner found 6-point gaps marked "No clear
 * difference" unconvincing. Used for converting/defending and openings.
 */
export const SLIGHT_GAP = 0.04

/**
 * The same rule for mistake rates: a gap of at least this many mistakes per 100 moves (the
 * difference the Skills page shows) reads "slightly better/worse" whenever there's enough data.
 * One threshold for both directions, so a bigger gap never gets a weaker grade.
 */
export const SLIGHT_RATE_GAP = 1.5
