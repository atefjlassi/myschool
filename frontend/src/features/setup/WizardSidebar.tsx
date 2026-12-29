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
      <div className="lg:px-2 [&_[data-slot=progress-indicator]]:bg-chalk-yellow [&_[data-slot=progress-track]]:bg-sidebar-accent [&_[data-slot=progress-value]]:text-sidebar-foreground">
        <SetupProgressBar label={t('progress.label')} percent={summary.percent} showLabel />
      </div>
      <Button
        variant="ghost"
        disabled={!hydrated}
        aria-expanded={open}
        aria-controls="wizard-steps"
        onClick={() => setOpenOn(open ? null : pathname)}
        data-testid="wizard-steps-toggle"
        className="justify-between hover:bg-sidebar-accent hover:text-sidebar-accent-foreground aria-expanded:bg-sidebar-accent aria-expanded:text-sidebar-accent-foreground lg:hidden dark:hover:bg-sidebar-accent"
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
        className={buttonVariants({ variant: 'chalk', className: 'lg:mx-2' })}
      >
        {t('nav.later')}
      </Link>
    </aside>
  );
}
