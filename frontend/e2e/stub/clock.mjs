// The stub e2e run on one fixed day, so months and amounts never depend on the day of the machine.
// playwright.config.ts sets E2E_CLOCK_OFFSET once. The stub and Next preload clock-preload.mjs; the
// browser gets `shiftClock` from e2e/test.ts. Time still runs: tokens expire as usual.
export const clockOffset = Number(process.env.E2E_CLOCK_OFFSET ?? 0);

/** Moves `Date` by `offset` ms. It also runs in the browser: use nothing from outside the function. */
export function shiftClock(offset) {
  const now = Date.now;
  Date.now = () => now() + offset;
  globalThis.Date = new Proxy(Date, {
    construct: (target, args, self) =>
      Reflect.construct(target, args.length ? args : [target.now()], self),
  });
}
