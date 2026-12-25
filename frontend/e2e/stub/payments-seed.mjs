// F-105: what payments.mjs keeps. No import from data.mjs (it calls us at load).
export const seedPayments = () => ({
  payments: [],
  /** Of every payment. `status` for cheques and traites only. */
  means: [],
  /** `{ meansId, installmentId, amount, useId, released }`; `released`: null, 'status', 'cancel', 'undo'. */
  lines: [],
  uses: [],
  refunds: [],
  /** Last receipt number by establishment. */
  counters: {},
  /** What the specs check: PDFs asked, keys of the payments received. */
  prints: [],
  keys: [],
});
