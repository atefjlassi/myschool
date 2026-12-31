'use client';

import { useEffect, useRef } from 'react';

/**
 * Puts the focus on the first field that is wrong, each time `failure` changes. The buttons of a tall window stay in
 * sight, so the field may be out of it (F-111).
 */
export function useFirstError(failure: unknown) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (failure) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [failure]);
  return form;
}
