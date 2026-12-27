import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

/** Placeholder logo (no logo yet, ADR-0012): "M" monogram, with the app name unless `compact`. */
export function BrandMark({
  compact = false,
  onDark = false,
}: {
  compact?: boolean;
  /** On the violet menu: white mark and name. */
  onDark?: boolean;
}) {
  const t = useTranslations('common');
  return (
    <span className="flex items-center gap-2.5">
      <span
        aria-hidden
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-lg text-lg font-semibold',
          onDark ? 'bg-white text-brand-700' : 'bg-brand-500 text-white',
        )}
      >
        M
      </span>
      <span
        className={cn(
          compact ? 'sr-only' : 'text-title-sm font-semibold',
          !compact && (onDark ? 'text-white' : 'text-gray-800 dark:text-white/90'),
        )}
      >
        {t('appName')}
      </span>
    </span>
  );
}
