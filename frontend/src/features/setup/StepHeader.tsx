import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { pageTitleClass } from '@/components/page-title-class';
import { PageHeader } from '@/components/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { nameOf } from './catalog-label';
import { type StepRef, stepPosition } from './steps';
import type { SetupProgress } from './types';

/** Title and description of a wizard step or Settings page (the page's `<h1>`). */
export function StepHeader({
  title,
  description,
  context,
  actions,
}: {
  title: string;
  description?: string;
  /** Line above the title, e.g. the step's position. */
  context?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <PageHeader>
      <div className="flex min-w-0 flex-col gap-1">
        {context && (
          <p className="text-sm font-medium text-muted-foreground" data-testid="step-context">
            {context}
          </p>
        )}
        <h1 className={pageTitleClass} data-testid="step-title">
          {title}
        </h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </PageHeader>
  );
}

/** `StepHeader` of a wizard step: "Étape 5 sur 11 · Collège – Ennasr". */
export function WizardStepHeader({
  progress,
  step,
  title,
  description,
}: {
  progress: SetupProgress;
  step: StepRef;
  title: string;
  description?: string;
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const { number, total } = stepPosition(progress, step);
  const establishment = progress.establishments.find(
    (e) => e.establishmentId === step.establishmentId,
  );
  const position = t('stepper.position', { n: number, total });
  return (
    <StepHeader
      context={
        establishment ? (
          <>
            {position} · <bdi>{nameOf(establishment, locale)}</bdi>
          </>
        ) : (
          position
        )
      }
      title={title}
      description={description}
    />
  );
}

/** Card holding a step's form. */
// `overflow-clip`: with `hidden`, the bar of the levels would not stick to the bottom of the screen.
export function StepCard({ children }: { children: ReactNode }) {
  return (
    <Card className="min-w-0 overflow-clip">
      <CardContent className="flex min-w-0 flex-col gap-6">{children}</CardContent>
    </Card>
  );
}
