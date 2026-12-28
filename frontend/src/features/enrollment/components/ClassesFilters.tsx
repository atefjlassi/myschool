'use client';

import { useTranslations } from 'next-intl';
import { FieldSelect } from '@/components/FieldSelect';
import { useHydrated } from '@/components/use-hydrated';
import { useRouter } from '@/i18n/navigation';

type Option = { id: string; label: string };
const toOption = ({ id, label }: Option) => ({ value: id, label });

/** Establishment (from two) and school year of a page (classes, fee plan), kept in the URL. */
export function ClassesFilters({
  establishments,
  establishmentId,
  years,
  yearId,
  path = '/classes',
}: {
  establishments: Option[];
  establishmentId: string;
  years: Option[];
  yearId?: string;
  path?: string;
}) {
  const t = useTranslations('enrollment');
  const router = useRouter();
  const hydrated = useHydrated();
  if (establishments.length < 2 && years.length < 2) return null;
  return (
    <div className="flex flex-col gap-3 sm:flex-row" data-testid="classes-filters">
      {establishments.length >= 2 && (
        <div className="sm:w-64">
          <FieldSelect
            id="classes-establishment"
            label={t('fields.establishment')}
            value={establishmentId}
            disabled={!hydrated}
            onValueChange={(id) => router.replace(`${path}?establishment=${id}`)}
            options={establishments.map(toOption)}
            data-testid="classes-establishment"
          />
        </div>
      )}
      {years.length >= 2 && (
        <div className="sm:w-44">
          <FieldSelect
            id="classes-year"
            label={t('fields.year')}
            value={yearId ?? ''}
            disabled={!hydrated}
            onValueChange={(id) =>
              router.replace(`${path}?establishment=${establishmentId}&year=${id}`)
            }
            options={years.map(toOption)}
            data-testid="classes-year"
          />
        </div>
      )}
    </div>
  );
}
