'use client';

import { SearchIcon, SlidersHorizontalIcon, XIcon } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { useHydrated } from '@/components/use-hydrated';
import { usePathname, useRouter } from '@/i18n/navigation';
import { onNavigationStart } from '@/lib/navigation-start';
import { cn } from '@/lib/utils';
import { AGE_GROUP_KEYS } from '../list-params';
import { GENDERS } from '../types';
import { Badge } from '@/components/ui/badge';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';

const DEBOUNCE_MS = 300;

type Filter = {
  /** URL parameter. */
  name: 'establishment' | 'level' | 'class' | 'age' | 'gender';
  label: string;
  all: string;
  options: Array<{ value: string; label: string }>;
};

/**
 * Search + filters of the student and family lists (AC-18, AC-19b, AC-20a): search from 2 characters
 * (hint at 1), debounced ~300 ms; the URL keeps every choice so Back returns to the same result; any
 * change goes back to page 1 and keeps the tab. Search terms are never logged. The search stays visible;
 * several filters fold behind a "Filtres" toggle showing how many are active, a single one does not.
 * Active filters are listed as chips that remove them. A search still pending never overrides a page the
 * user opened meanwhile (BUG-003).
 */
export function ListFilters({
  kind,
  establishments = [],
  levels = [],
  classes = [],
}: {
  kind: 'students' | 'families';
  /** Establishment options (already labelled in the UI language); the filter shows from 2. */
  establishments?: Array<{ id: string; label: string }>;
  /** Levels of the national catalog open this year, and the classes (F-103 AC-18). */
  levels?: Array<{ value: string; label: string }>;
  classes?: Array<{ value: string; label: string }>;
}) {
  const t = useTranslations('students');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const urlQ = params.get('q') ?? '';
  const [q, setQ] = useState(urlQ);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Searches this box sent to the URL and not seen back yet. */
  const sent = useRef(new Set<string>());
  const form = useRef<HTMLFormElement>(null);
  /** The query last asked for: a second choice made before the page answers builds on the first. */
  const urlQuery = params.toString();
  const latest = useRef(urlQuery);
  useEffect(() => {
    latest.current = urlQuery;
  }, [urlQuery]);
  const hydrated = useHydrated();
  useEffect(() => () => (timer.current ? clearTimeout(timer.current) : undefined), []);

  /** This component is calling the router: not a navigation started elsewhere. */
  const navigating = useRef(false);
  /** A link, a row or Back was used: the pending search waits for the page it opens. */
  const interrupted = useRef(false);

  /** A class belongs to one level and establishment; "non inscrits" have no level. */
  function choose(name: Filter['name'], value: string) {
    const chosen = new URLSearchParams(latest.current).get('class');
    navigate({
      [name]: value,
      ...(name === 'class' && value === 'none' && { level: null }),
      ...((name === 'level' || name === 'establishment') &&
        chosen !== 'without' &&
        !(name === 'establishment' && chosen === 'none') && { class: null }),
    });
  }

  function navigate(changes: Record<string, string | null>) {
    const next = new URLSearchParams(latest.current);
    if (typeof changes.q === 'string' && changes.q !== urlQ) sent.current.add(changes.q);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    next.delete('page');
    next.delete('done');
    const query = next.toString();
    latest.current = query;
    navigating.current = true;
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    navigating.current = false;
  }

  function onSearch(value: string) {
    setQ(value);
    searchSoon(value);
  }

  function searchSoon(value: string) {
    if (timer.current) clearTimeout(timer.current);
    const trimmed = value.trim();
    if (trimmed.length === 1) return;
    timer.current = setTimeout(() => navigate({ q: trimmed }), DEBOUNCE_MS);
  }

  const onStart = useEffectEvent((url: string, type: string) => {
    if (navigating.current) return;
    // A link to the page already shown changes nothing. On Back the address has already changed.
    if (type !== 'traverse' && new URL(url, location.href).href === location.href) return;
    if (timer.current) clearTimeout(timer.current);
    interrupted.current = true;
  });
  useEffect(() => onNavigationStart(({ url, type }) => onStart(url, type)), []);
  // Still on this list (another tab or page of it): what the box shows is searched there.
  const resume = useEffectEvent(() => {
    if (!interrupted.current) return;
    interrupted.current = false;
    if (q.trim() !== urlQ) searchSoon(q);
  });
  useEffect(() => resume(), [urlQuery]);

  // "Effacer la recherche" or Back changes the URL from outside: the box follows it. A search typed
  // here comes back later than the next keystroke and must not overwrite it.
  useEffect(() => {
    if (sent.current.delete(urlQ)) return;
    if (timer.current) clearTimeout(timer.current);
    setQ(urlQ);
  }, [urlQ]);

  /** The chip disappears with its filter: keep the keyboard position in the form. */
  function removeFilters(names: Array<Filter['name']>) {
    navigate(Object.fromEntries(names.map((name) => [name, null])));
    form.current?.focus();
  }

  const filters: Filter[] = [];
  if (establishments.length >= 2) {
    filters.push({
      name: 'establishment',
      label: t('list.filterEstablishment'),
      all: t('list.allEstablishments'),
      options: establishments.map((e) => ({ value: e.id, label: e.label })),
    });
  }
  if (kind === 'students') {
    if (levels.length > 0) {
      filters.push(
        {
          name: 'level',
          label: t('list.filterLevel'),
          all: t('list.allLevels'),
          options: levels,
        },
        {
          name: 'class',
          label: t('list.filterClass'),
          all: t('list.allClasses'),
          options: [
            { value: 'without', label: t('list.withoutClass') },
            { value: 'none', label: t('list.notEnrolled') },
            ...classes,
          ],
        },
      );
    }
    filters.push(
      {
        name: 'age',
        label: t('list.filterAge'),
        all: t('list.allAges'),
        options: AGE_GROUP_KEYS.map((key) => ({ value: key, label: t(`ageGroup.${key}`) })),
      },
      {
        name: 'gender',
        label: t('list.filterGender'),
        all: t('list.allGenders'),
        options: GENDERS.map((g) => ({ value: g, label: t(`gender.${g}`) })),
      },
    );
  }
  const active = filters.flatMap((f) => {
    const option = f.options.find((o) => o.value === params.get(f.name));
    return option ? [{ filter: f, option }] : [];
  });

  const folds = filters.length > 1;
  const searchId = `${kind}-search`;
  const filtersId = `${kind}-filters`;
  const tooShort = q.trim().length === 1;
  return (
    <form
      ref={form}
      role="search"
      tabIndex={-1}
      className="flex flex-col gap-4 p-4 outline-none"
      onSubmit={(e) => {
        e.preventDefault();
        if (timer.current) clearTimeout(timer.current);
        if (!tooShort) navigate({ q: q.trim() });
      }}
    >
      <Field className="min-w-0">
        <FieldLabel htmlFor={searchId}>
          {kind === 'students' ? t('list.searchLabel') : t('families.searchLabel')}
        </FieldLabel>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <SearchIcon
              aria-hidden
              className="pointer-events-none absolute inset-s-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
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
          {folds && (
            <Button
              type="button"
              variant="outline"
              className="shrink-0"
              aria-expanded={filtersOpen}
              aria-controls={filtersId}
              disabled={!hydrated}
              onClick={() => setFiltersOpen((o) => !o)}
              data-testid="filters-toggle"
            >
              <SlidersHorizontalIcon data-icon="inline-start" aria-hidden />
              {t('list.filtersToggle')}
              {active.length > 0 && (
                <>
                  <Badge aria-hidden variant="secondary" data-testid="filters-count">
                    {active.length}
                  </Badge>
                  <span className="sr-only">
                    {t('list.filtersActive', { count: active.length })}
                  </span>
                </>
              )}
            </Button>
          )}
        </div>
        {tooShort && (
          <FieldDescription id={`${searchId}-hint`} data-testid="search-min">
            {t('list.searchMin')}
          </FieldDescription>
        )}
      </Field>
      {filters.length > 0 && (
        <div
          id={filtersId}
          data-testid="filters-panel"
          className={cn(
            'flex-col gap-3 md:flex-row md:flex-wrap',
            folds && !filtersOpen ? 'hidden' : 'flex',
          )}
        >
          {filters.map((f) => (
            <Field key={f.name} className="md:min-w-40 md:flex-1">
              <FieldLabel htmlFor={`${kind}-${f.name}`}>{f.label}</FieldLabel>
              <NativeSelect
                className="w-full"
                id={`${kind}-${f.name}`}
                value={active.find((a) => a.filter.name === f.name)?.option.value ?? ''}
                disabled={!hydrated}
                onChange={(e) => choose(f.name, e.target.value)}
                data-testid={`${kind}-${f.name}`}
              >
                <option value="">{f.all}</option>
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          ))}
        </div>
      )}
      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" data-testid="filter-chips">
          {active.map(({ filter, option }) => (
            <Button
              key={filter.name}
              type="button"
              variant="secondary"
              size="sm"
              disabled={!hydrated}
              aria-label={t('list.removeFilter', { filter: filter.label, value: option.label })}
              onClick={() => removeFilters([filter.name])}
              data-testid={`chip-${filter.name}`}
            >
              {t('list.chip', { filter: filter.label, value: option.label })}
              <XIcon data-icon="inline-end" aria-hidden />
            </Button>
          ))}
          <Button
            type="button"
            variant="link"
            size="sm"
            disabled={!hydrated}
            onClick={() => removeFilters(active.map((a) => a.filter.name))}
            data-testid="chips-clear"
          >
            {t('list.clearFilters')}
          </Button>
        </div>
      )}
    </form>
  );
}
