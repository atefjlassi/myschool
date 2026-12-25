// F-104 part E: what student-fees.mjs keeps. No import from data.mjs (it calls us at load).
export const seedFees = () => ({
  /** By id. */
  subscriptions: new Map(),
  /** Individual ones, by id. */
  individual: new Map(),
  /** Staff discount by enrollment id: `{ fromMonth, toMonth, version }`. */
  staff: new Map(),
  /** Last month of an automatic sibling discount, by enrollment id. */
  siblingEnd: new Map(),
  /** By installment id, most recent first. */
  corrections: new Map(),
  /** Installments cancelled by a decision. */
  removed: new Set(),
  /** F-105: paid installments that keep their amount, by id, with their enrollment. */
  kept: new Map(),
  /** By enrollment id. */
  firstMonth: new Map(),
  /** Staff mark by family id. */
  marks: new Map(),
  reviews: [],
});

/** Number of subscriptions by service. */
export function serviceSubscribers(fees) {
  const counts = new Map();
  for (const s of fees.subscriptions.values())
    counts.set(s.schoolServiceId, (counts.get(s.schoolServiceId) ?? 0) + 1);
  return counts;
}
