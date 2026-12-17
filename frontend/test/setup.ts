import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// Base UI mounts popups (dialog, menu, sheet) asynchronously; under a full parallel run jsdom can
// need more than the default 1 s for `findBy*` / `waitFor` (ADR-0012).
configure({ asyncUtilTimeout: 3000 });

afterEach(() => {
  cleanup();
});
