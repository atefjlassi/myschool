import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Titled part of a page: `<h2>`, optional actions, then the content in a column, without a frame. */
export function Section({
  title,
  description,
  actions,
  children,
  testId,
  sheet = false,
  className,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  testId?: string;
  /** White sheet, for a form beside something else. */
  sheet?: boolean;
  className?: string;
}) {
  return (
    <section
      data-slot="section"
      data-testid={testId}
      className={cn(
        'flex min-w-0 flex-col gap-4',
        sheet && 'rounded-xl bg-card p-4 ring-1 ring-border sm:p-6',
        className,
      )}
    >
      {(title || actions) && (
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-col gap-1">
            {title && <h2 className="font-heading text-xl leading-snug font-semibold">{title}</h2>}
            {description && <p className="text-muted-foreground">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** Sections one under the other, with a line between them. */
export function SectionStack({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-8 [&>[data-slot=section]:not(:first-child)]:border-t [&>[data-slot=section]:not(:first-child)]:pt-8',
        className,
      )}
      {...props}
    />
  );
}

/** Two `SectionStack`s side by side, one under the other when there is no room. */
export function SectionColumns({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'grid items-start gap-x-14 gap-y-8 lg:grid-cols-[1.5fr_1fr] max-lg:[&>*:not(:first-child)]:border-t max-lg:[&>*:not(:first-child)]:pt-8',
        className,
      )}
      {...props}
    />
  );
}
