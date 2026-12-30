import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { pageTitleClass } from '@/components/page-title-class';
import { PageHeader } from '@/components/PageHeader';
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
      <div className="flex min-w-0 flex-col gap-3">
        {context && (
          <p className="font-medium text-muted-foreground" data-testid="step-context">
            {context}
          </p>
        )}
        <h1 className={pageTitleClass} data-testid="step-title">
          {title}
        </h1>
        {description && <p className="max-w-prose text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </PageHeader>
  );
}

/** `StepHeader` of a wizard step: its position, then its establishment. */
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
          <span className="flex flex-wrap gap-x-4">
            <span>{position}</span>
            <bdi className="text-foreground">{nameOf(establishment, locale)}</bdi>
          </span>
        ) : (
          position
        )
      }
      title={title}
      description={description}
    />
  );
}

/** What a step or a settings page holds, under its title. */
export function StepBody({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-6">{children}</div>;
}
