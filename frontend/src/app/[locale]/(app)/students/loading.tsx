import { useTranslations } from 'next-intl';

/** Six skeleton rows while the list loads (design §3.1 "loading"). */
export default function Loading() {
  const t = useTranslations('common');
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-3" data-testid="list-loading">
      <span className="sr-only">{t('loading')}</span>
      <div className="h-8 w-40 rounded-lg bg-gray-100 dark:bg-white/5" />
      <div className="h-11 w-full rounded-lg bg-gray-100 dark:bg-white/5" />
      {Array.from({ length: 6 }, (_, i) => (
        <div
          key={i}
          className="h-12 w-full rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-white/5"
        />
      ))}
    </div>
  );
}
