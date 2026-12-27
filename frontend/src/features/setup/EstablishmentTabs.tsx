'use client';

import { ChevronLeftIcon } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { pageTitleClass } from '@/components/page-title-class';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { useHydrated } from '@/components/use-hydrated';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { ESTABLISHMENT_STEPS, settingsHref } from './steps';

/** Tabs whose content belongs to a school year. */
const YEARLY = ['ACADEMIC_YEAR', 'LEVELS', 'CLASSES'] as const;

/**
 * Top of one establishment's settings: back to the list, its name, the school year and one row of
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
      <Link
        href="/settings/establishments"
        className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-medium text-brand-600 hover:underline sm:min-h-0 dark:text-brand-400"
      >
        <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
        {t('establishments')}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3 page-banner">
        <h1 className={pageTitleClass} data-testid="settings-establishment-name">
          <bdi>{name}</bdi>
        </h1>
        {yearly && years.length > 0 && chosen !== 'new' && (
          <div className="flex items-center gap-2">
            <Label htmlFor="settings-year">{t('year')}</Label>
            <NativeSelect
              id="settings-year"
              value={yearId ?? currentYearId ?? ''}
              disabled={!hydrated}
              onChange={(e) => router.push(`${pathname}?year=${e.target.value}`)}
              data-testid="settings-year"
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.label}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
      </div>
      <nav
        aria-label={t('establishmentTabs')}
        className="overflow-x-auto border-b border-gray-200 dark:border-gray-800"
      >
        <ul className="flex gap-1">
          {tabs.map((tab) => {
            const current = pathname === tab.href;
            return (
              <li key={tab.href}>
                <Link
                  href={tab.keepYear && yearId ? `${tab.href}?year=${yearId}` : tab.href}
                  aria-current={current ? 'page' : undefined}
                  data-testid={tab.testId}
                  className={cn(
                    'inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap outline-none focus-visible:shadow-focus-ring',
                    current
                      ? 'border-brand-500 text-brand-600 dark:text-brand-400'
                      : 'border-transparent text-gray-600 hover:border-gray-300 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200',
                  )}
                >
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
