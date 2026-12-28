'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { displayName, scriptAttrs } from '../names';
import type { GuardianValues, StudentValues } from '../schemas';
import { type GapGroup, IncompleteCallout } from './IncompleteCallout';
import { SectionCard } from '@/components/SectionCard';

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
    <aside className="contents lg:sticky lg:top-20 lg:flex lg:flex-col lg:gap-4">
      <SectionCard testId="registration-summary" title={t('reg.summary')}>
        {undecidedFamily ? (
          <p
            id="registration-decide"
            className="text-muted-foreground"
            data-testid="registration-decide"
          >
            {t('reg.decide', { family: undecidedFamily })}
          </p>
        ) : (
          <>
            <dl className="flex flex-col gap-3">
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
      </SectionCard>

      <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:-mb-6 md:px-6 lg:static lg:m-0 lg:flex-col lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
        <Button
          type="submit"
          className="flex-1 lg:flex-none"
          disabled={pending || undecidedFamily !== null}
          aria-describedby={undecidedFamily ? 'registration-decide' : undefined}
          data-testid="registration-save"
        >
          {pending ? t('common.saving') : sibling ? t('reg.saveSibling') : t('reg.save')}
        </Button>
        <Link href="/students" className={buttonVariants({ variant: 'outline' })}>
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
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium wrap-break-word">{children}</dd>
    </div>
  );
}
