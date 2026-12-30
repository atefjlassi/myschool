import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';

/** Skeleton of a list page: title, search, then rows. */
export function ListLoading({ testId = 'list-loading' }: { testId?: string }) {
  const t = useTranslations('common');
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-6" data-testid={testId}>
      <span className="sr-only">{t('loading')}</span>
      <Skeleton className="h-10 w-56 max-w-full" />
      <Skeleton className="h-8 w-full" />
      <div className="flex flex-col divide-y border-y">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 py-4">
            <Skeleton className="h-5 flex-1" />
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-5 w-32 max-sm:hidden" />
          </div>
        ))}
      </div>
    </div>
  );
}
