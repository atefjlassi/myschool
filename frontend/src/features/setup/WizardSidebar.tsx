'use client';

import { ChevronDownIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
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
    <aside className="flex flex-col gap-3 border-b border-sidebar-border bg-sidebar px-4 py-3 text-sidebar-foreground lg:sticky lg:top-0 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:h-dvh lg:gap-4 lg:overflow-y-auto lg:border-e lg:border-b-0 lg:px-2 lg:pt-0 lg:pb-4">
      <div className="hidden h-14 shrink-0 items-center px-2 lg:flex">
        <BrandMark />
      </div>
      <div className="lg:px-2">
        <SetupProgressBar label={t('progress.label')} percent={summary.percent} showLabel />
      </div>
      <Button
        variant="ghost"
        disabled={!hydrated}
        aria-expanded={open}
        aria-controls="wizard-steps"
        onClick={() => setOpenOn(open ? null : pathname)}
        data-testid="wizard-steps-toggle"
        className="justify-between lg:hidden"
      >
        {t('progress.showSteps')}
        <ChevronDownIcon
          data-icon="inline-end"
          aria-hidden
          className={cn('transition-transform', open && 'rotate-180')}
        />
      </Button>
      <div id="wizard-steps" className={cn('flex-1 flex-col lg:flex', open ? 'flex' : 'hidden')}>
        <WizardStepper groups={groups} />
      </div>
      <Link
        href="/"
        data-testid="setup-later"
        className={buttonVariants({ variant: 'outline', className: 'lg:mx-2' })}
      >
        {t('nav.later')}
      </Link>
    </aside>
  );
}
