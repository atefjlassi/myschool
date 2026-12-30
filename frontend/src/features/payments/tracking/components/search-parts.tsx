'use client';

import { SlidersHorizontalIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';
import { DRAFT_PREFIX } from '@/components/draft-storage';
import { SearchInput } from '@/components/SearchInput';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { useHydrated } from '@/components/use-hydrated';
import { ListPager } from '@/features/students/components/ListPager';
import type { PageMetadata } from '@/features/students/types';
import { cn } from '@/lib/utils';

/**
 * The search text of a list, kept for this tab of the browser: it is a name, so it stays out of the URL,
 * and it is still there after a reload and with "Back" (F-106 AC-13). Removed at the logout, like the
 * drafts of the forms.
 */
export function useKeptText(name: string): [string, (text: string) => void] {
  const key = `${DRAFT_PREFIX}search.${name}`;
  const hydrated = useHydrated();
  const [typed, setTyped] = useState<string | null>(null);
  let kept = '';
  if (hydrated && typed === null) {
    try {
      kept = sessionStorage.getItem(key) ?? '';
    } catch {
      // Private mode: the text is lost with the page.
    }
  }
  const text = typed ?? kept;
  useEffect(() => {
    if (typed === null) return;
    try {
      if (typed.trim()) sessionStorage.setItem(key, typed);
      else sessionStorage.removeItem(key);
    } catch {
      // Same.
    }
  }, [key, typed]);
  return [text, setTyped];
}

/** Search field, and the other filters: folded on a phone. */
export function ListSearch({
  id,
  label,
  placeholder,
  value,
  onChange,
  active,
  children,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (text: string) => void;
  /** Number of filters in use. */
  active: number;
  children: ReactNode;
}) {
  const t = useTranslations('payments');
  const hydrated = useHydrated();
  const [unfolded, setUnfolded] = useState(false);
  const short = value.trim().length === 1;
  return (
    <div
      role="search"
      className="grid gap-4 md:grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] md:items-start"
    >
      <Field className="min-w-0 md:col-span-2">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <div className="flex gap-2">
          <SearchInput
            id={id}
            maxLength={100}
            value={value}
            disabled={!hydrated}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            aria-describedby={short ? `${id}-min` : undefined}
            data-testid={id}
          />
          <Button
            variant="outline"
            className="md:hidden"
            aria-expanded={unfolded}
            aria-controls={`${id}-filters`}
            disabled={!hydrated}
            onClick={() => setUnfolded((o) => !o)}
            data-testid={`${id}-toggle`}
          >
            <SlidersHorizontalIcon data-icon="inline-start" />
            {active > 0
              ? t('pieces', { name: t('list.filters'), count: active })
              : t('list.filters')}
          </Button>
        </div>
        {short && <FieldDescription id={`${id}-min`}>{t('list.min')}</FieldDescription>}
      </Field>
      <div
        id={`${id}-filters`}
        className={cn('grid-cols-2 gap-4 md:contents', unfolded ? 'grid' : 'hidden')}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * The page asked is past the end, because its last lines left the list: the last page there is now, or
 * `null` when there is nothing to change. An empty page would say that the whole list is empty (AC-35).
 */
export const pageBefore = (
  found: { content: readonly unknown[]; page: PageMetadata } | null,
  asked: number,
): number | null =>
  found && found.content.length === 0 && found.page.totalPages > 0 && asked >= found.page.totalPages
    ? found.page.totalPages - 1
    : null;

/** Links while the page is in the URL, buttons for a search: its text is not. */
export function Pager({
  page,
  hrefFor,
  onPage,
}: {
  page: PageMetadata;
  hrefFor: (page: number) => string;
  /** Of a search. */
  onPage?: (page: number) => void;
}) {
  const ts = useTranslations('students');
  if (!onPage || page.totalPages <= 1) return <ListPager page={page} hrefFor={hrefFor} />;
  return (
    <nav aria-label={ts('common.pagination')} className="flex items-center justify-between gap-2">
      <bdi dir="ltr" className="text-muted-foreground tabular-nums">
        {page.number + 1} / {page.totalPages}
      </bdi>
      <span className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page.number === 0}
          onClick={() => onPage(page.number - 1)}
        >
          {ts('common.prev')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page.number + 1 >= page.totalPages}
          onClick={() => onPage(page.number + 1)}
        >
          {ts('common.next')}
        </Button>
      </span>
    </nav>
  );
}
