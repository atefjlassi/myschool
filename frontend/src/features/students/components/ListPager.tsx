import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import type { PageMetadata } from '../types';

/** "1–25 sur 132" with Précédent / Suivant links that keep the current filters (design §3.1). */
export function ListPager({
  page,
  hrefFor,
}: {
  page: PageMetadata;
  /** Path (without locale) of a page index. */
  hrefFor: (page: number) => string;
}) {
  const t = useTranslations('students');
  if (page.totalElements === 0) return null;
  const from = page.number * page.size + 1;
  const to = Math.min(page.totalElements, (page.number + 1) * page.size);
  const hasPrev = page.number > 0;
  const hasNext = page.number + 1 < page.totalPages;
  return (
    <nav
      aria-label={t('common.pagination')}
      className="flex flex-wrap items-center justify-between gap-3 text-sm text-gray-600 dark:text-gray-400"
    >
      <span data-testid="pager-range">
        {t.rich('common.range', {
          from,
          to,
          total: page.totalElements,
          // "1–25" keeps its order inside an Arabic sentence.
          ltr: (chunks) => <bdi dir="ltr">{chunks}</bdi>,
        })}
      </span>
      {(hasPrev || hasNext) && (
        <span className="flex gap-2">
          {hasPrev && (
            <Link
              href={hrefFor(page.number - 1)}
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className: 'max-md:h-11',
              })}
              data-testid="pager-prev"
            >
              <ChevronLeftIcon className="rtl:rotate-180" />
              {t('common.prev')}
            </Link>
          )}
          {hasNext && (
            <Link
              href={hrefFor(page.number + 1)}
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className: 'max-md:h-11',
              })}
              data-testid="pager-next"
            >
              {t('common.next')}
              <ChevronRightIcon className="rtl:rotate-180" />
            </Link>
          )}
        </span>
      )}
    </nav>
  );
}

/** `path?…&page=n` keeping the other params; page 0 drops the param. */
export function pageHref(
  path: string,
  params: Record<string, string | undefined>,
  page: number,
): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  if (page > 0) sp.set('page', String(page));
  const q = sp.toString();
  return q ? `${path}?${q}` : path;
}
