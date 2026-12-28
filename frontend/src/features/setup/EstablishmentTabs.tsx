'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { NavTabs } from '@/components/NavTabs';
import { pageTitleClass } from '@/components/page-title-class';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { PageHeader } from '@/components/PageHeader';
import { Field, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useHydrated } from '@/components/use-hydrated';
import { usePathname, useRouter } from '@/i18n/navigation';
import { ESTABLISHMENT_STEPS, settingsHref } from './steps';

/** Tabs whose content belongs to a school year. */
const YEARLY = ['ACADEMIC_YEAR', 'LEVELS', 'CLASSES'] as const;

/**
 * Top of one establishment's settings: the way back to the list, its name, the school year and one row of
 * tabs. The chosen year stays in the URL (`?year=`) from tab to tab.
 */
export function EstablishmentTabs({
  establishmentId,
  name,
  years,
  currentYearId,
}: {
  establishmentId: string;
  name: string;
  years: Array<{ id: string; label: string }>;
  currentYearId: string | null;
}) {
  const t = useTranslations('settings');
  const pathname = usePathname();
  const router = useRouter();
  const hydrated = useHydrated();
  const chosen = useSearchParams().get('year');
  const base = `/settings/establishments/${establishmentId}`;
  const yearId = years.some((y) => y.id === chosen) ? chosen : null;
  const yearly = YEARLY.some((step) => settingsHref(establishmentId, step) === pathname);
  const tabs = [
    { href: base, label: t('overview'), testId: 'est-tab-overview', keepYear: false },
    ...ESTABLISHMENT_STEPS.map((step) => ({
      href: settingsHref(establishmentId, step),
      label: t(`tab.${step}`),
      testId: `est-tab-${settingsHref(establishmentId, step).split('/').at(-1)}`,
      keepYear: YEARLY.some((s) => s === step),
    })),
  ];
  return (
    <div className="flex flex-col gap-4">
      <PageBreadcrumb
        parents={[{ href: '/settings/establishments', label: t('establishments') }]}
        current={<bdi>{name}</bdi>}
      />
      <PageHeader>
        <h1 className={pageTitleClass} data-testid="settings-establishment-name">
          <bdi>{name}</bdi>
        </h1>
        {yearly && years.length > 0 && chosen !== 'new' && (
          <Field orientation="horizontal" className="w-auto">
            <FieldLabel htmlFor="settings-year">{t('year')}</FieldLabel>
            <NativeSelect
              id="settings-year"
              value={yearId ?? currentYearId ?? ''}
              disabled={!hydrated}
              onChange={(e) => router.push(`${pathname}?year=${e.target.value}`)}
              data-testid="settings-year"
            >
              {years.map((y) => (
                <NativeSelectOption key={y.id} value={y.id}>
                  {y.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        )}
      </PageHeader>
      <NavTabs
        label={t('establishmentTabs')}
        tabs={tabs.map(({ href, label, testId, keepYear }) => ({
          href: keepYear && yearId ? `${href}?year=${yearId}` : href,
          label,
          testId,
          current: pathname === href,
        }))}
      />
    </div>
  );
}
