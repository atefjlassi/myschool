import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';

/** Skeleton of a list page: title, search, then rows. */
export function ListLoading({ testId = 'list-loading' }: { testId?: string }) {
  const t = useTranslations('common');
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-6" data-testid={testId}>
      <span className="sr-only">{t('loading')}</span>
      <Skeleton className="h-8 w-40" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-9 w-full" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}
