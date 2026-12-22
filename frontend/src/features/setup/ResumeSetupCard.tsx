import { useLocale, useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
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
    <section
      data-testid="resume-setup"
      className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-2xl border border-brand-200 bg-brand-50 p-5 dark:border-brand-500/30 dark:bg-brand-500/10"
    >
      <div className="flex min-w-0 flex-[1_1_20rem] flex-col gap-1.5">
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
          {t('resume.title')}
        </h2>
        <p className="text-sm text-gray-700 dark:text-gray-300">
          {t('resume.progress', { done, total })}{' '}
          {establishment
            ? t('resume.nextIn', { step, establishment: nameOf(establishment, locale) })
            : t('resume.next', { step })}
        </p>
        <SetupProgressBar label={t('progress.label')} percent={percent} />
      </div>
      <Link
        href={stepHref(next)}
        className={buttonVariants({ className: 'h-11 w-full sm:w-auto' })}
        data-testid="resume-setup-link"
      >
        {t('resume.action')}
      </Link>
    </section>
  );
}
