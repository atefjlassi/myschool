import { type ReactNode, useId } from 'react';
import { Card, CardFooter } from '@/components/ui/card';

/** White sheet of a form: its sections one under the other, then the buttons. */
export function FormSheet({
  children,
  footer,
  testId,
}: {
  children: ReactNode;
  footer?: ReactNode;
  testId?: string;
}) {
  return (
    <Card data-testid={testId} className="@container min-w-0 gap-0 py-0">
      <div className="flex flex-col divide-y">{children}</div>
      {footer && <CardFooter className="flex-wrap gap-2 px-4 @xl:px-6">{footer}</CardFooter>}
    </Card>
  );
}

/** Part of a `FormSheet`: its name and help beside the fields, or above them when there is no room. */
export function FormSection({
  title,
  description,
  children,
  testId,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  testId?: string;
}) {
  const titleId = useId();
  return (
    <section
      role="group"
      aria-labelledby={titleId}
      data-testid={testId}
      className="grid gap-x-10 gap-y-4 px-4 py-6 @xl:px-6 @4xl:grid-cols-[14rem_minmax(0,1fr)]"
    >
      <div className="flex flex-col gap-1.5">
        <h2 id={titleId} className="font-heading text-lg leading-snug font-semibold">
          {title}
        </h2>
        {description && <p className="text-muted-foreground">{description}</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-5">{children}</div>
    </section>
  );
}
