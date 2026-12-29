import type { ReactNode } from 'react';

/**
 * A button on the line of labelled fields. Use it in a row aligned at the top (`sm:items-start`): an error
 * under one field then moves nothing (BUG-002). From 640px it keeps the room of a label above the button.
 */
export function FieldAction({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span aria-hidden className="hidden text-sm leading-snug sm:block">
        {'\u00a0'}
      </span>
      {children}
    </div>
  );
}
