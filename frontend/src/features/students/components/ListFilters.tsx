'use client';

import { useHydrated } from '@/components/use-hydrated';
import { SearchIcon } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { usePathname, useRouter } from '@/i18n/navigation';
import type { StudentStatusFilter } from '../types';

const DEBOUNCE_MS = 300;

/**
 * Search + filters of the student and family lists (design §3.1, AC-18): search from 2
 * characters (hint at 1), debounced ~300 ms; the URL keeps `q`, `status`, `establishment` so Back
 * returns to the same result; any change goes back to page 1. Search terms are never logged.
 */
export function ListFilters({
  kind,
  establishments = [],
}: {
  kind: 'students' | 'families';
  /** Establishment options (already labelled in the UI language); the filter shows from 2. */
  establishments?: Array<{ id: string; label: string }>;
}) {
  const t = useTranslations('students');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydrated = useHydrated();
  useEffect(() => () => (timer.current ? clearTimeout(timer.current) : undefined), []);

  function navigate(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    next.delete('page');
    next.delete('done');
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  function onSearch(value: string) {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    const trimmed = value.trim();
    if (trimmed.length === 1) return;
    timer.current = setTimeout(() => navigate({ q: trimmed }), DEBOUNCE_MS);
  }

  const searchId = `${kind}-search`;
  const tooShort = q.trim().length === 1;
  return (
    <form
      role="search"
      className="flex flex-col gap-3 md:flex-row md:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        if (!tooShort) navigate({ q: q.trim() });
      }}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Label htmlFor={searchId}>
          {kind === 'students' ? t('list.searchLabel') : t('families.searchLabel')}
        </Label>
        <div className="relative">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute inset-s-3 top-1/2 size-4 -translate-y-1/2 text-gray-400"
          />
          <Input
            id={searchId}
            type="search"
            dir="auto"
            autoComplete="off"
            value={q}
            disabled={!hydrated}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={
              kind === 'students' ? t('list.searchPlaceholder') : t('families.searchPlaceholder')
            }
            aria-describedby={tooShort ? `${searchId}-hint` : undefined}
            className="ps-9"
            data-testid={`${kind}-search`}
          />
        </div>
        {tooShort && (
          <p id={`${searchId}-hint`} className="text-xs text-gray-500" data-testid="search-min">
            {t('list.searchMin')}
          </p>
        )}
      </div>
      {kind === 'students' && (
        <>
          <div className="flex flex-col gap-1.5 md:w-44">
            <Label htmlFor="students-status">{t('list.filterStatus')}</Label>
            <NativeSelect
              id="students-status"
              value={(params.get('status') as StudentStatusFilter | null) ?? 'ACTIVE'}
              disabled={!hydrated}
              onChange={(e) =>
                navigate({ status: e.target.value === 'ACTIVE' ? null : e.target.value })
              }
              data-testid="students-status"
            >
              <option value="ACTIVE">{t('list.filterActive')}</option>
              <option value="ARCHIVED">{t('list.filterArchived')}</option>
              <option value="ALL">{t('list.filterAll')}</option>
            </NativeSelect>
          </div>
          {establishments.length >= 2 && (
            <div className="flex flex-col gap-1.5 md:w-64">
              <Label htmlFor="students-establishment">{t('list.filterEstablishment')}</Label>
              <NativeSelect
                id="students-establishment"
                value={params.get('establishment') ?? ''}
                disabled={!hydrated}
                onChange={(e) => navigate({ establishment: e.target.value })}
                data-testid="students-establishment"
              >
                <option value="">{t('list.allEstablishments')}</option>
                {establishments.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
        </>
      )}
    </form>
  );
}
