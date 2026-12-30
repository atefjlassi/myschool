import { Children, type ReactNode } from 'react';

/**
 * Top of a record (student, family, class, payment): the way back and the actions, the name in the
 * language of the page with the other one facing it, then one line of facts. On a phone the actions
 * come last.
 */
export function RecordHeader({
  breadcrumb,
  mark,
  title,
  badges,
  other,
  facts,
  actions,
}: {
  breadcrumb: ReactNode;
  /** Disc in the colour of the level. */
  mark?: ReactNode;
  title: ReactNode;
  badges?: ReactNode;
  /** The name in the other language. */
  other?: ReactNode;
  facts?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header
      data-slot="record-header"
      className="grid gap-y-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-4"
    >
      <div className="min-w-0 self-center">{breadcrumb}</div>
      <div className="flex min-w-0 items-center gap-4 sm:col-span-2 sm:row-start-2 md:gap-5">
        {mark}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              {title}
              {badges}
            </div>
            {other}
          </div>
          {facts}
        </div>
      </div>
      {Children.toArray(actions).length > 0 && (
        <div className="flex flex-wrap gap-2 max-sm:*:flex-1 sm:col-start-2 sm:row-start-1 sm:justify-end">
          {actions}
        </div>
      )}
    </header>
  );
}

/** The name in the other language, facing the title. */
export function OtherName({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <p
      data-testid={testId}
      className="text-start font-heading text-2xl leading-tight text-muted-foreground md:text-3xl"
    >
      {children}
    </p>
  );
}
