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
