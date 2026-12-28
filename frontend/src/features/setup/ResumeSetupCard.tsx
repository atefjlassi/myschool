import { useLocale, useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { nameOf } from './catalog-label';
import { SetupProgressBar } from './SetupProgressBar';
import { setupSummary, stepHref, type StepRef } from './steps';
import type { SetupProgress } from './types';

/** Home, while the setup is unfinished (AC-1a): what is done, the next step and the way back. */
export function ResumeSetupCard({ progress, next }: { progress: SetupProgress; next: StepRef }) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const { done, total, percent } = setupSummary(progress);
  const establishment = progress.establishments.find(
    (e) => e.establishmentId === next.establishmentId,
  );
  const step = t(`steps.${next.step}`);
  return (
    <Card data-testid="resume-setup">
      <CardContent className="flex flex-wrap items-center gap-x-8 gap-y-4">
        <div className="flex min-w-0 flex-[1_1_20rem] flex-col gap-2">
          <CardTitle>
            <h2>{t('resume.title')}</h2>
          </CardTitle>
          <CardDescription>
            {t('resume.progress', { done, total })}{' '}
            {establishment
              ? t('resume.nextIn', { step, establishment: nameOf(establishment, locale) })
              : t('resume.next', { step })}
          </CardDescription>
          <SetupProgressBar label={t('progress.label')} percent={percent} />
        </div>
        <Link
          href={stepHref(next)}
          className={buttonVariants({ className: 'w-full sm:w-auto' })}
          data-testid="resume-setup-link"
        >
          {t('resume.action')}
        </Link>
      </CardContent>
    </Card>
  );
}
