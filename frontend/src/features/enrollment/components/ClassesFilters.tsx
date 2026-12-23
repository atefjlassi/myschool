'use client';

import { useTranslations } from 'next-intl';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { useHydrated } from '@/components/use-hydrated';
import { useRouter } from '@/i18n/navigation';

type Option = { id: string; label: string };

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
        <div className="flex flex-col gap-1.5 sm:min-w-64">
          <Label htmlFor="classes-establishment">{t('fields.establishment')}</Label>
          <NativeSelect
            id="classes-establishment"
            value={establishmentId}
            disabled={!hydrated}
            onChange={(e) => router.replace(`${path}?establishment=${e.target.value}`)}
            data-testid="classes-establishment"
          >
            {establishments.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      {years.length >= 2 && (
        <div className="flex flex-col gap-1.5 sm:min-w-44">
          <Label htmlFor="classes-year">{t('fields.year')}</Label>
          <NativeSelect
            id="classes-year"
            value={yearId}
            disabled={!hydrated}
            onChange={(e) =>
              router.replace(`${path}?establishment=${establishmentId}&year=${e.target.value}`)
            }
            data-testid="classes-year"
          >
            {years.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
    </div>
  );
}
