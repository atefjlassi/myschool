import { useTranslations } from 'next-intl';
import { Notice } from '@/components/Notice';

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
    <Notice tone="destructive" role="alert" testId={testId ?? 'action-error'}>
      {preferField && tFields.has(code)
        ? tFields(code as 'validation.invalid')
        : t.has(code)
          ? t(code as 'unknown')
          : t('unknown')}
    </Notice>
  );
}
