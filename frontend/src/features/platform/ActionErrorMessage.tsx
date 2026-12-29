import { useTranslations } from 'next-intl';
import { Notice } from '@/components/Notice';
import { ResultToast } from '@/components/ResultToast';

/**
 * Translated `errors.codes.*` message of a failed action, in a toast (IMP-006). With `preferField`, a
 * code that also has a field message (`errors.fields.*`, e.g. the console wording of
 * `invitation.accountInOtherOrganization`, F-006 AC-8) shows that one. `inPage`: a state of the page, not
 * the result of an action.
 */
export function ActionErrorMessage({
  code,
  trigger,
  testId = 'action-error',
  preferField = false,
  inPage = false,
}: {
  code?: string;
  /** The failure: the same code of a second attempt shows again. */
  trigger?: unknown;
  testId?: string;
  preferField?: boolean;
  inPage?: boolean;
}) {
  const t = useTranslations('errors.codes');
  const tFields = useTranslations('errors.fields');
  if (!code) return null;
  const text =
    preferField && tFields.has(code)
      ? tFields(code as 'validation.invalid')
      : t.has(code)
        ? t(code as 'unknown')
        : t('unknown');
  if (inPage) {
    return (
      <Notice tone="destructive" role="alert" testId={testId}>
        {text}
      </Notice>
    );
  }
  return <ResultToast tone="destructive" text={text} trigger={trigger} testId={testId} />;
}
