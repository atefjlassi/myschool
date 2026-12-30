import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import type { PageMetadata } from './types';

/** Previous/next links of a paginated list; `hrefFor(page)` keeps the current filters. */
export function Pager({
  page,
  hrefs,
}: {
  page: PageMetadata;
  hrefs: { prev: string; next: string };
}) {
  const t = useTranslations('platform.pager');
  if (page.totalPages <= 1) return null;
  const hasPrev = page.number > 0;
  const hasNext = page.number + 1 < page.totalPages;
  return (
    <nav
      aria-label={t('label')}
      className="flex items-center justify-between gap-3 border-t pt-4 text-muted-foreground"
    >
      <span data-testid="pager-status">
        {t('status', { page: page.number + 1, pages: page.totalPages })}
      </span>
      <span className="flex gap-2">
        {hasPrev ? (
          <NextLink
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
            href={hrefs.prev}
            data-testid="pager-prev"
          >
            <ChevronLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
            {t('previous')}
          </NextLink>
        ) : null}
        {hasNext ? (
          <NextLink
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
            href={hrefs.next}
            data-testid="pager-next"
          >
            {t('next')}
            <ChevronRightIcon data-icon="inline-end" className="rtl:rotate-180" />
          </NextLink>
        ) : null}
      </span>
    </nav>
  );
}
