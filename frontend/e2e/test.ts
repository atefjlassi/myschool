import { test as base } from '@playwright/test';
import { clockOffset, shiftClock } from './stub/clock.mjs';

export * from '@playwright/test';

/** `test` of every stub spec: the browser has the same day as the stub and Next. */
export const test = base.extend({
  context: async ({ context }, provide) => {
    await context.addInitScript(shiftClock, clockOffset);
    await provide(context);
  },
});
