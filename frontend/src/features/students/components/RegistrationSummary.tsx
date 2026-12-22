'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { displayName, scriptAttrs } from '../names';
import type { GuardianValues, StudentValues } from '../schemas';
import { type GapGroup, IncompleteCallout } from './IncompleteCallout';

/**
 * Summary beside the registration form (docs/design/ui-redesign): who is being registered, what is
 * still missing for the documents (AC-6, never blocking), and the save button. From `lg` it is a
 * card that stays in view; below, the summary ends the form and the buttons stick to the bottom.
 */
export function RegistrationSummary({
  familyName,
  student,
  gapGroups,
  undecidedFamily,
  sibling,
  pending,
}: {
  /** Known family (sibling mode) or the one being created; empty until a name is typed. */
  familyName: string;
  student: StudentValues;
  gapGroups: GapGroup[];
  /** Name of the known family the user must accept or refuse before saving (AC-8, AC-9). */
  undecidedFamily: string | null;
  sibling: boolean;
  pending: boolean;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const name = displayName(student, locale, 'natural');
  return (
    <aside className="contents lg:sticky lg:top-21 lg:flex lg:flex-col lg:gap-4 lg:rounded-2xl lg:border lg:border-gray-200 lg:bg-white lg:p-5 lg:shadow-theme-xs lg:dark:border-gray-800 lg:dark:bg-white/3">
      <section
        aria-labelledby="registration-summary-title"
        data-testid="registration-summary"
        className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-4 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 dark:border-gray-800 dark:bg-white/3 lg:dark:bg-transparent"
      >
        <h2
          id="registration-summary-title"
          className="text-base font-semibold text-gray-800 dark:text-white/90"
        >
          {t('reg.summary')}
        </h2>
        {undecidedFamily ? (
          <p
            id="registration-decide"
            className="text-sm text-gray-600 dark:text-gray-400"
            data-testid="registration-decide"
          >
            {t('reg.decide', { family: undecidedFamily })}
          </p>
        ) : (
          <>
            <dl className="flex flex-col gap-3 text-sm">
              <Item label={t('reg.sectionFamily')}>
                {familyName
                  ? sibling
                    ? familyName
                    : t('reg.newFamily', { family: familyName })
                  : t('common.none')}
              </Item>
              <Item label={t('reg.sectionStudent')}>
                {name.text ? (
                  <bdi {...scriptAttrs(name.script)}>{name.text}</bdi>
                ) : (
                  t('common.none')
                )}
              </Item>
            </dl>
            <IncompleteCallout groups={gapGroups} showCanSave />
          </>
        )}
      </section>

      <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex gap-2.5 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:-mb-6 sm:px-6 lg:static lg:m-0 lg:flex-col lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none dark:border-gray-800 dark:bg-gray-900/95 lg:dark:bg-transparent">
        <Button
          type="submit"
          className="h-11 flex-1 lg:flex-none"
          disabled={pending || undecidedFamily !== null}
          aria-describedby={undecidedFamily ? 'registration-decide' : undefined}
          data-testid="registration-save"
        >
          {pending ? t('common.saving') : sibling ? t('reg.saveSibling') : t('reg.save')}
        </Button>
        <Link
          href="/students"
          className={buttonVariants({ variant: 'outline', className: 'h-11' })}
        >
          {t('common.cancel')}
        </Link>
      </div>
    </aside>
  );
}

/** Last name of the family being created: the main guardian's, in the UI language if typed. */
export function typedLastName(guardian: GuardianValues, locale: string): string {
  const [first, second] =
    locale === 'ar'
      ? [guardian.lastNameAr, guardian.lastNameFr]
      : [guardian.lastNameFr, guardian.lastNameAr];
  return first.trim() || second.trim();
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-gray-600 dark:text-gray-400">{label}</dt>
      <dd className="font-medium wrap-break-word text-gray-800 dark:text-white/90">{children}</dd>
    </div>
  );
}
