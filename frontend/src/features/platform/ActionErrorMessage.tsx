import { useTranslations } from 'next-intl';

/** Translated `errors.codes.*` message of a failed action (`role="alert"`). */
export function ActionErrorMessage({ code, testId }: { code?: string; testId?: string }) {
  const t = useTranslations('errors.codes');
  if (!code) return null;
  return (
    <p
      role="alert"
      data-testid={testId ?? 'action-error'}
      className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
    >
      {t.has(code) ? t(code as 'unknown') : t('unknown')}
    </p>
  );
}
