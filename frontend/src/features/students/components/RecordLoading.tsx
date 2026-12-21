import { useTranslations } from 'next-intl';

const block = 'rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-white/5';

/**
 * Skeleton of a student or family record (back link, title, badges, two cards) so opening a
 * record does not flash the list's table rows.
 */
export function RecordLoading({ testId = 'record-loading' }: { testId?: string }) {
  const t = useTranslations('common');
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-5" data-testid={testId}>
      <span className="sr-only">{t('loading')}</span>
      <div className={`h-4 w-28 ${block}`} />
      <div className="flex flex-col gap-2">
        <div className={`h-8 w-64 max-w-full ${block}`} />
        <div className={`h-5 w-48 max-w-full ${block}`} />
        <div className="flex gap-2">
          <div className={`h-5.5 w-16 ${block}`} />
          <div className={`h-5.5 w-24 ${block}`} />
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        {[0, 1].map((card) => (
          <div
            key={card}
            className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5 dark:border-gray-800 dark:bg-white/3"
          >
            <div className={`h-5 w-32 ${block}`} />
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className={`h-4 w-full ${block}`} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
