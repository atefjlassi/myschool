import type { ReactNode } from 'react';

/** Title and description of a wizard step or Settings page. */
export function StepHeader({
  title,
  description,
  context,
}: {
  title: string;
  description?: string;
  /** e.g. the establishment name of an establishment step. */
  context?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-1">
      {context && (
        <p
          className="text-sm font-medium text-brand-600 dark:text-brand-400"
          data-testid="step-context"
        >
          {context}
        </p>
      )}
      <h2
        className="text-title-sm font-semibold text-gray-800 dark:text-white/90"
        data-testid="step-title"
      >
        {title}
      </h2>
      {description && <p className="text-sm text-gray-500 dark:text-gray-400">{description}</p>}
    </header>
  );
}
