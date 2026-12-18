import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getMe } from '@/features/me/data';
import { organizationName } from '@/features/me/org-name';
import { getSetupProgress, requireSetupAccess } from '@/features/setup/data';
import { stepperGroups } from '@/features/setup/steps';
import { WizardStepper } from '@/features/setup/WizardStepper';

/**
 * Setup wizard frame (design §8.1): `OWNER` or `DIRECTOR` (forbidden page otherwise), the scoped
 * progress drives the stepper (a DIRECTOR sees only their establishments' steps).
 */
export default async function SetupLayout({ children, params }: LayoutProps<'/[locale]/setup'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireSetupAccess();
  const [me, progress, t] = await Promise.all([
    getMe(),
    getSetupProgress(),
    getTranslations('setup'),
  ]);
  return (
    <div className="flex flex-col gap-6" data-testid="setup-page">
      <header className="flex flex-col gap-1">
        <h1 className="text-title-lg font-semibold text-gray-800 dark:text-white/90">
          {t('title')}
        </h1>
        {me.activeTenant && (
          <p className="text-sm text-gray-500 dark:text-gray-400" data-testid="setup-organization">
            {t('subtitle', { organization: organizationName(me.activeTenant, locale) })}
          </p>
        )}
      </header>
      <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <aside className="min-w-0">
          <WizardStepper groups={stepperGroups(progress)} />
        </aside>
        <section className="flex min-w-0 flex-col gap-6 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-800 dark:bg-white/3">
          {children}
        </section>
      </div>
    </div>
  );
}
