import { useTranslations } from 'next-intl';

/**
 * Translated `errors.codes.*` message of a failed action (`role="alert"`). With `preferField`, a
 * code that also has a field message (`errors.fields.*`, e.g. the console wording of
 * `invitation.accountInOtherOrganization`, F-006 AC-8) shows that one.
 */
export function ActionErrorMessage({
  code,
  testId,
  preferField = false,
}: {
  code?: string;
  testId?: string;
  preferField?: boolean;
}) {
  const t = useTranslations('errors.codes');
  const tFields = useTranslations('errors.fields');
  if (!code) return null;
  return (
    <p
      role="alert"
      data-testid={testId ?? 'action-error'}
      className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
    >
      {preferField && tFields.has(code)
        ? tFields(code as 'validation.invalid')
        : t.has(code)
          ? t(code as 'unknown')
          : t('unknown')}
    </p>
  );
}
