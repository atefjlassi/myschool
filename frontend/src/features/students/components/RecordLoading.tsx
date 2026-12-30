import { useTranslations } from 'next-intl';
import { SectionColumns } from '@/components/Section';
import { Skeleton } from '@/components/ui/skeleton';

/** Skeleton of a record: way back, name, facts, two columns. */
export function RecordLoading({ testId = 'record-loading' }: { testId?: string }) {
  const t = useTranslations('common');
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-8" data-testid={testId}>
      <span className="sr-only">{t('loading')}</span>
      <Skeleton className="h-5 w-40" />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-72 max-w-full" />
        <Skeleton className="h-5 w-96 max-w-full" />
      </div>
      <SectionColumns className="border-t pt-8">
        {[0, 1].map((column) => (
          <div key={column} className="flex flex-col gap-4">
            <Skeleton className="h-6 w-40" />
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-5 w-full" />
            ))}
          </div>
        ))}
      </SectionColumns>
    </div>
  );
}
