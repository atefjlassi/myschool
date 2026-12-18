import { getLocale, getTranslations } from 'next-intl/server';
import { nameOf } from '@/features/setup/catalog-label';
import { establishmentContext } from '@/features/setup/data';
import { settingsHref } from '@/features/setup/steps';
import { SubNav } from '@/features/setup/SubNav';

/** One establishment's Settings (AC-9): overview, years, levels, classes, services. */
export default async function EstablishmentSettingsLayout({
  children,
  params,
}: LayoutProps<'/[locale]/settings/establishments/[establishmentId]'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const [t, ts, locale] = await Promise.all([
    getTranslations('settings'),
    getTranslations('setup'),
    getLocale(),
  ]);
  const base = `/settings/establishments/${establishmentId}`;
  return (
    <div className="flex flex-col gap-4">
      <h2
        className="text-title-sm font-semibold text-gray-800 dark:text-white/90"
        data-testid="settings-establishment-name"
      >
        {nameOf(ctx.establishment, locale)}
      </h2>
      <SubNav
        label={t('establishmentTabs')}
        items={[
          { href: base, label: t('overview'), testId: 'est-tab-overview', exact: true },
          {
            href: settingsHref(establishmentId, 'ACADEMIC_YEAR'),
            label: t('academicYears'),
            testId: 'est-tab-academic-years',
          },
          {
            href: settingsHref(establishmentId, 'LEVELS'),
            label: ts('steps.LEVELS'),
            testId: 'est-tab-levels',
          },
          {
            href: settingsHref(establishmentId, 'CLASSES'),
            label: ts('steps.CLASSES'),
            testId: 'est-tab-classes',
          },
          {
            href: settingsHref(establishmentId, 'SERVICES'),
            label: ts('steps.SERVICES'),
            testId: 'est-tab-services',
          },
        ]}
      />
      <div className="flex min-w-0 flex-col gap-6 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-800 dark:bg-white/3">
        {children}
      </div>
    </div>
  );
}
