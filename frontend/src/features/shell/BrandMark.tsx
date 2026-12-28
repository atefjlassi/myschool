import { useTranslations } from 'next-intl';

/** Placeholder logo (no logo yet): "M" monogram and the app name, which a collapsed menu clips. */
export function BrandMark() {
  const t = useTranslations('common');
  return (
    <span className="flex items-center gap-2 overflow-hidden">
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-base font-semibold text-primary-foreground"
      >
        M
      </span>
      <span className="truncate text-base font-semibold">{t('appName')}</span>
    </span>
  );
}
