import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import type { AcademicYear } from './types';

/** Settings: links to the establishment's years (`?year=<id>`), plus "new" when allowed. */
export function YearSwitcher({
  basePath,
  years,
  selectedId,
  allowNew = false,
  isNew = false,
}: {
  basePath: string;
  years: AcademicYear[];
  selectedId: string | null;
  allowNew?: boolean;
  isNew?: boolean;
}) {
  const t = useTranslations('settings');
  if (years.length <= 1 && !allowNew) return null;
  const chip = (active: boolean) =>
    cn(
      'rounded-full border px-3 py-1 text-sm tabular-nums',
      active
        ? 'border-brand-500 bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-400'
        : 'border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-400',
    );
  return (
    <nav aria-label={t('years')} className="flex flex-wrap gap-2" data-testid="year-switcher">
      {years.map((y) => (
        <Link
          key={y.id}
          href={`${basePath}?year=${y.id}`}
          aria-current={!isNew && y.id === selectedId ? 'page' : undefined}
          className={chip(!isNew && y.id === selectedId)}
        >
          {y.label}
        </Link>
      ))}
      {allowNew && (
        <Link
          href={`${basePath}?year=new`}
          aria-current={isNew ? 'page' : undefined}
          className={chip(isNew)}
          data-testid="year-new"
        >
          {t('newYear')}
        </Link>
      )}
    </nav>
  );
}
