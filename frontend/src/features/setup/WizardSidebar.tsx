'use client';

import { ChevronDownIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { BrandMark } from '@/features/shell/BrandMark';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { SetupProgressBar } from './SetupProgressBar';
import type { SetupSummary, StepperGroup } from './steps';
import { WizardStepper } from './WizardStepper';

/** Progress, steps and "Terminer plus tard": a column from `lg`, a folding panel on a phone. */
export function WizardSidebar({
  groups,
  summary,
}: {
  groups: StepperGroup[];
  summary: SetupSummary;
}) {
  const t = useTranslations('setup');
  const pathname = usePathname();
  const hydrated = useHydrated();
  // Remembering the page it was opened on closes the panel once a step is chosen.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  return (
    <aside className="flex flex-col gap-3 border-b border-gray-200 bg-white px-4 py-3 lg:sticky lg:top-0 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:h-dvh lg:gap-4 lg:overflow-y-auto lg:border-e lg:border-b-0 lg:border-dashed lg:border-brand-300 lg:px-3 lg:pt-4 lg:pb-5 dark:border-gray-800 dark:bg-gray-900">
      <div className="hidden px-2.5 lg:block">
        <BrandMark />
      </div>
      <div className="lg:px-2.5">
        <SetupProgressBar label={t('progress.label')} percent={summary.percent} showLabel />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
        <button
          type="button"
          disabled={!hydrated}
          aria-expanded={open}
          aria-controls="wizard-steps"
          onClick={() => setOpenOn(open ? null : pathname)}
          data-testid="wizard-steps-toggle"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-brand-600 outline-none focus-visible:shadow-focus-ring dark:text-brand-400"
        >
          {t('progress.showSteps')}
          <ChevronDownIcon
            aria-hidden
            className={cn('size-4 transition-transform', open && 'rotate-180')}
          />
        </button>
      </div>
      <div id="wizard-steps" className={cn('flex-1 flex-col lg:flex', open ? 'flex' : 'hidden')}>
        <WizardStepper groups={groups} />
      </div>
      <Link
        href="/"
        data-testid="setup-later"
        className={buttonVariants({ variant: 'outline', className: 'h-11 lg:mx-2.5' })}
      >
        {t('nav.later')}
      </Link>
    </aside>
  );
}
