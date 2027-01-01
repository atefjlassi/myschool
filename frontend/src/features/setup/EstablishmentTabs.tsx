'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { NavTabs } from '@/components/NavTabs';
import { pageTitleClass } from '@/components/page-title-class';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { OtherName, RecordHeader } from '@/components/RecordHeader';
import { Field, FieldLabel } from '@/components/ui/field';
import { SelectInput } from '@/components/SelectInput';
import { useHydrated } from '@/components/use-hydrated';
import { isLevelSubjectsPath, subjectsHref } from '@/features/subjects/hrefs';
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
  otherName,
  years,
  currentYearId,
}: {
  establishmentId: string;
  name: string;
  otherName?: { text: string; lang: string } | null;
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
  const subjects = subjectsHref(establishmentId);
  const yearly =
    pathname === subjects ||
    YEARLY.some((step) => settingsHref(establishmentId, step) === pathname);
  const tabs = [
    { href: base, label: t('overview'), testId: 'est-tab-overview', keepYear: false },
    ...ESTABLISHMENT_STEPS.flatMap((step) => [
      {
        href: settingsHref(establishmentId, step),
        label: t(`tab.${step}`),
        testId: `est-tab-${settingsHref(establishmentId, step).split('/').at(-1)}`,
        keepYear: YEARLY.some((s) => s === step),
      },
      // F-201: not a step of the setup, so it is not in ESTABLISHMENT_STEPS.
      ...(step === 'LEVELS'
        ? [{ href: subjects, label: t('subjects'), testId: 'est-tab-subjects', keepYear: true }]
        : []),
    ]),
  ];
  if (isLevelSubjectsPath(pathname)) return null;
  return (
    <div className="flex flex-col gap-6">
      <RecordHeader
        breadcrumb={
          <PageBreadcrumb
            parents={[{ href: '/settings/establishments', label: t('establishments') }]}
            current={<bdi>{name}</bdi>}
          />
        }
        title={
          <h1 className={pageTitleClass} data-testid="settings-establishment-name">
            <bdi>{name}</bdi>
          </h1>
        }
        other={
          otherName && (
            <OtherName>
              <bdi lang={otherName.lang}>{otherName.text}</bdi>
            </OtherName>
          )
        }
        actions={
          yearly &&
          years.length > 0 &&
          chosen !== 'new' && (
            <Field orientation="horizontal" className="w-auto">
              <FieldLabel htmlFor="settings-year">{t('year')}</FieldLabel>
              <SelectInput
                id="settings-year"
                value={yearId ?? currentYearId ?? ''}
                disabled={!hydrated}
                onValueChange={(year) => router.push(`${pathname}?year=${year}`)}
                options={years.map((y) => ({ value: y.id, label: y.label }))}
                data-testid="settings-year"
              />
            </Field>
          )
        }
      />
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
