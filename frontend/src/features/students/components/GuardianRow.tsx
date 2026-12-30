import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { otherName, scriptAttrs } from '../names';
import type { StudentDetail } from '../types';
import { CallLink, PersonName, PhoneText, PrimaryBadge } from './bits';

type Person = StudentDetail['family']['guardians'][number];

/** A guardian: name, relationship, the name in the other language, and the number to call. */
export function GuardianRow({
  guardian: g,
  email,
  badges,
  menu,
  testId,
}: {
  guardian: Person;
  email?: string | null;
  badges?: ReactNode;
  menu?: ReactNode;
  testId?: string;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const other = otherName(g, locale, 'natural');
  return (
    <li
      data-testid={testId}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-3.5 first:pt-0 last:pb-0"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <PersonName names={g} order="natural" className="text-base font-medium" />
          {g.primary && <PrimaryBadge />}
          {badges}
        </span>
        <span className="flex flex-wrap items-baseline gap-x-3 text-muted-foreground">
          {t(`rel.${g.relationship}`)}
          {other && (
            <bdi {...scriptAttrs(other.script)} className="meta-line-lg">
              {other.text}
            </bdi>
          )}
        </span>
        {g.secondPhone && (
          <span className="text-muted-foreground">
            {t('f.secondPhone')} : <PhoneText phone={g.secondPhone} link />
          </span>
        )}
        {email && (
          <span className="text-start break-all text-muted-foreground">
            <bdi dir="ltr">{email}</bdi>
          </span>
        )}
      </div>
      {(g.phone || menu) && (
        <div className="flex items-center gap-2">
          <CallLink phone={g.phone} />
          {menu}
        </div>
      )}
    </li>
  );
}
