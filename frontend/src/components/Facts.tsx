import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type Fact = {
  key: string;
  label: string;
  value: ReactNode;
  /** The value alone says what it is ("10 ans"): the label is for screen readers. */
  plain?: boolean;
};

/** One line of facts under the name of a record. */
export function Facts({ facts, testId }: { facts: Fact[]; testId?: string }) {
  return (
    <dl data-testid={testId} className="flex flex-wrap items-center gap-x-6 gap-y-2">
      {facts.map(({ key, label, value, plain }) => (
        <div key={key} className="flex min-w-0 items-center gap-1.5">
          <dt className={cn(plain ? 'sr-only' : 'text-muted-foreground')}>{label}</dt>
          <dd data-testid={`fact-${key}`} className="min-w-0 font-medium">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Label at the start, value at the end, one line each. */
export function DataList({ className, ...props }: ComponentProps<'dl'>) {
  return <dl className={cn('flex flex-col divide-y', className)} {...props} />;
}

export function DataRow({
  label,
  stacked = false,
  children,
}: {
  label: ReactNode;
  /** A long text goes under its label. */
  stacked?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex gap-x-6 gap-y-1 py-2.5 first:pt-0 last:pb-0',
        stacked ? 'flex-col' : 'items-baseline justify-between',
      )}
    >
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className={cn('min-w-0 font-medium', !stacked && 'text-end')}>{children}</dd>
    </div>
  );
}
