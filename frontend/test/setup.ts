import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// Base UI mounts popups (dialog, menu, sheet) asynchronously; under a full parallel run jsdom can
// need more than the default 1 s for `findBy*` / `waitFor` (ADR-0012). 10 s: still under the 15 s
// testTimeout (vitest.config.mts), so a real failure reports the assertion, not a test timeout.
configure({ asyncUtilTimeout: 10_000 });

afterEach(() => {
  cleanup();
});

// jsdom has no layout, so nothing ever resizes.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// jsdom has no pointer capture; the toasts (sonner) ask for it when they are pressed.
if (typeof Element !== 'undefined') Element.prototype.setPointerCapture ??= () => {};
