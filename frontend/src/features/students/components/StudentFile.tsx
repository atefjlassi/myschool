'use client';

import { PlusIcon, TriangleAlertIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { WarningCallout } from '@/components/WarningCallout';
import { EnrollmentText } from '@/features/enrollment/components/bits';
import { Link } from '@/i18n/navigation';
import { ageOn, formatPlainDate } from '@/lib/dates';
import { establishmentName, otherName, scriptAttrs, type Script } from '../names';
import type { DocumentGap, StudentDetail } from '../types';
import {
  CallLink,
  Card,
  MatriculeText,
  OtherEstablishmentBadge,
  PersonName,
  PhoneText,
  PrimaryBadge,
  StatusBadge,
} from './bits';

/** Class, age, matricule and establishment under the student's name. */
export function StudentFacts({ student, today }: { student: StudentDetail; today: string }) {
  const t = useTranslations('students');
  const locale = useLocale();
  const facts: Array<[string, string, ReactNode]> = [
    [
      'class',
      t('f.class'),
      student.status === 'ARCHIVED' && !student.currentEnrollment ? (
        t('common.none')
      ) : (
        <EnrollmentText key="class" enrollment={student.currentEnrollment} />
      ),
    ],
    [
      'age',
      t('detail.age'),
      student.birthDate ? (
        t('detail.ageYears', { n: ageOn(student.birthDate, today) })
      ) : (
        <Missing key="age" />
      ),
    ],
    ['matricule', t('f.matricule'), <MatriculeText key="matricule" value={student.matricule} />],
    ['establishment', t('f.establishment'), establishmentName(student.establishment, locale)],
  ];
  return (
    <dl
      data-testid="student-facts"
      className="grid grid-cols-2 gap-x-5 gap-y-3 border-t border-gray-200 pt-4 sm:grid-cols-4 dark:border-gray-800"
    >
      {facts.map(([key, label, value]) => (
        <div key={key} className="min-w-0">
          <dt className="text-sm text-gray-600 dark:text-gray-400">{label}</dt>
          <dd
            data-testid={`fact-${key}`}
            className="text-base font-medium text-gray-800 dark:text-white/90"
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Names what is missing for the official documents (AC-6), with the way to fix it. */
export function MissingInfo({ gaps, action }: { gaps: DocumentGap[]; action?: ReactNode }) {
  const t = useTranslations('students');
  const messages: Record<DocumentGap, string> = {
    NAME_FR: t('warn.nameFr'),
    NAME_AR: t('warn.nameAr'),
    BIRTH_DATE: t('warn.birthDate'),
    GENDER: t('warn.gender'),
    PHONE: t('warn.phone'),
  };
  return (
    <WarningCallout testId="incomplete-callout" action={action}>
      <strong className="font-semibold">{gaps.map((gap) => messages[gap]).join(' ')}</strong>
      <span>{t('warn.needed')}</span>
    </WarningCallout>
  );
}

/** The family: who to call first, then brothers and sisters. */
export function StudentFamilyCard({
  student,
  familyName,
  showEstablishment,
  canAddSibling,
}: {
  student: StudentDetail;
  familyName: string;
  showEstablishment: boolean;
  canAddSibling: boolean;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const { family } = student;
  return (
    <Card
      title={familyName}
      testId="family-card"
      actions={
        <Link
          href={`/families/${family.id}`}
          prefetch={false}
          className="inline-flex min-h-11 items-center text-sm font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-400"
          data-testid="open-family"
        >
          {t('detail.openFamily')}
        </Link>
      }
    >
      <h3 className="text-sm font-semibold">{t('detail.guardians')}</h3>
      <ul className="flex flex-col gap-3" data-testid="family-guardians">
        {family.guardians.map((g) => {
          const other = otherName(g, locale, 'natural');
          return (
            <li
              key={g.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 px-3.5 py-3 text-sm dark:border-gray-800"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <PersonName names={g} order="natural" className="font-medium" />
                  {g.primary && <PrimaryBadge />}
                </span>
                <span className="text-gray-600 dark:text-gray-400">
                  {t(`rel.${g.relationship}`)}
                  {other && (
                    <>
                      {' · '}
                      <bdi {...scriptAttrs(other.script)} className="meta-line-lg">
                        {other.text}
                      </bdi>
                    </>
                  )}
                </span>
                {g.secondPhone && (
                  <span className="text-gray-600 dark:text-gray-400">
                    {t('f.secondPhone')} : <PhoneText phone={g.secondPhone} link />
                  </span>
                )}
              </div>
              <CallLink phone={g.phone} />
            </li>
          );
        })}
      </ul>

      <h3 className="text-sm font-semibold">{t('detail.siblings')}</h3>
      {family.siblings.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('detail.noSiblings')}</p>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="siblings">
          {family.siblings.map((c, i) => (
            <li
              key={c.id ?? `out-${i}`}
              data-testid={c.inScope ? 'sibling-in-scope' : 'sibling-out-of-scope'}
              className="flex flex-wrap items-center gap-2 text-sm text-gray-600 dark:text-gray-400"
            >
              {c.inScope && c.id ? (
                <Link
                  href={`/students/${c.id}`}
                  prefetch={false}
                  className="font-medium text-brand-600 hover:underline dark:text-brand-400"
                >
                  <PersonName names={c} order="natural" />
                </Link>
              ) : (
                <PersonName
                  names={c}
                  order="natural"
                  className="font-medium text-gray-800 dark:text-white/90"
                />
              )}
              {c.inScope && (
                <span>
                  · <MatriculeText value={c.matricule} />
                </span>
              )}
              {c.currentEnrollment && (
                <span>
                  · <EnrollmentText enrollment={c.currentEnrollment} />
                </span>
              )}
              {(showEstablishment || !c.inScope) && (
                <span>· {establishmentName(c.establishment, locale)}</span>
              )}
              {c.inScope ? (
                c.status === 'ARCHIVED' && <StatusBadge status="ARCHIVED" />
              ) : (
                <OtherEstablishmentBadge />
              )}
            </li>
          ))}
        </ul>
      )}
      {canAddSibling && (
        <Link
          href={`/students/new?familyId=${family.id}`}
          className={buttonVariants({ variant: 'outline', className: 'h-11 self-start' })}
          data-testid="add-sibling"
        >
          <PlusIcon />
          {t('action.addSibling')}
        </Link>
      )}
    </Card>
  );
}

/** Names in both scripts side by side, then what is not already under the title. */
export function StudentIdentityCard({ student }: { student: StudentDetail }) {
  const t = useTranslations('students');
  const locale = useLocale();
  const rows: Array<[string, string | null | undefined, string | null | undefined]> = [
    [t('detail.lastName'), student.lastNameFr, student.lastNameAr],
    [t('detail.firstName'), student.firstNameFr, student.firstNameAr],
  ];
  const head = 'px-3 py-2 text-start text-xs font-medium text-gray-600 dark:text-gray-400';
  return (
    <Card title={t('detail.identity')} testId="identity-card">
      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
        <table className="w-full table-fixed text-sm">
          <thead className="bg-gray-50 dark:bg-white/3">
            <tr>
              <td className="w-1/4" />
              <th scope="col" className={head}>
                {t('reg.namesFr')}
              </th>
              <th scope="col" className={head}>
                {t('reg.namesAr')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, fr, ar]) => (
              <tr key={label} className="border-t border-gray-200 dark:border-gray-800">
                <th scope="row" className={head}>
                  {label}
                </th>
                <NameCell value={fr} script="fr" />
                <NameCell value={ar} script="ar" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="grid gap-3.5 text-sm sm:grid-cols-2">
        <Field label={t('f.birthDate')}>
          {student.birthDate ? formatPlainDate(student.birthDate, locale) : <Missing />}
        </Field>
        <Field label={t('f.gender')}>
          {student.gender ? t(`gender.${student.gender}`) : <Missing />}
        </Field>
        <div className="sm:col-span-2">
          <Field label={t('f.notes')}>
            {student.notes ? (
              <span dir="auto" className="font-normal whitespace-pre-line">
                {student.notes}
              </span>
            ) : (
              <span className="font-normal">{t('detail.noNotes')}</span>
            )}
          </Field>
        </div>
      </dl>
    </Card>
  );
}

function NameCell({ value, script }: { value?: string | null; script: Script }) {
  return (
    <td className="px-3 py-2.5 text-start wrap-break-word text-gray-800 dark:text-white/90">
      {value ? (
        <bdi {...scriptAttrs(script)} className="ar-text">
          {value}
        </bdi>
      ) : (
        <Missing />
      )}
    </td>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-gray-600 dark:text-gray-400">{label}</dt>
      <dd className="font-medium text-gray-800 dark:text-white/90">{children}</dd>
    </div>
  );
}

function Missing() {
  const t = useTranslations('students');
  return (
    <span
      className="inline-flex items-center gap-1 text-sm font-normal text-amber-700 dark:text-amber-400"
      data-testid="not-provided"
    >
      <TriangleAlertIcon className="size-3.5 shrink-0" aria-hidden />
      {t('common.notProvided')}
    </span>
  );
}
