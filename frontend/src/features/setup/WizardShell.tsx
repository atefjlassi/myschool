import { pageMainClass } from '@/components/page-main-class';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';
import type { CurrentUser } from '@/features/me/data';
import { AppHeader } from '@/features/shell/AppHeader';
import { setupSummary, stepperGroups } from './steps';
import type { SetupProgress } from './types';
import { WizardSidebar } from './WizardSidebar';

/**
 * Full-page frame of the wizard: the steps in place of the menu, then the usual top bar and the
 * step. On a phone the steps fold under the top bar.
 */
export function WizardShell({
  me,
  activeTenantId,
  progress,
  banners,
  children,
}: {
  me: CurrentUser;
  activeTenantId: string;
  progress: SetupProgress;
  banners?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      data-testid="setup-page"
      className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)] lg:grid-rows-[3.5rem_1fr]"
    >
      <AppHeader
        me={me}
        activeTenantId={activeTenantId}
        navItems={[]}
        className="ps-4 lg:col-start-2 lg:row-start-1"
      />
      <WizardSidebar groups={stepperGroups(progress)} summary={setupSummary(progress)} />
      <main id="main" className={cn(pageMainClass, 'lg:col-start-2 lg:row-start-2')}>
        <div className="mx-auto flex max-w-5xl flex-col gap-6">
          {banners}
          {children}
        </div>
      </main>
    </div>
  );
}
