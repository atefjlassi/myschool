'use client';

import { PlusIcon, TriangleAlertIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { DataList, DataRow, Facts } from '@/components/Facts';
import { WarningCallout } from '@/components/WarningCallout';
import { EnrollmentText } from '@/features/enrollment/components/bits';
import { label as levelLabel } from '@/features/setup/catalog-label';
import { Link } from '@/i18n/navigation';
import { ageOn, formatPlainDate } from '@/lib/dates';
import { establishmentName, scriptAttrs, type Script } from '../names';
import type { DocumentGap, StudentDetail } from '../types';
import { MatriculeText, StatusBadge } from './bits';
import { ChildRow } from './ChildRow';
import { GuardianRow } from './GuardianRow';
import { Section } from '@/components/Section';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

/** Class, level, matricule, age and establishment on one line. */
export function StudentFacts({ student, today }: { student: StudentDetail; today: string }) {
  const t = useTranslations('students');
  const locale = useLocale();
  const enrollment = student.currentEnrollment;
  const left = student.status === 'ARCHIVED' && !enrollment;
  return (
    <Facts
      testId="student-facts"
      facts={[
        ...(left
          ? []
          : [
              {
                key: 'class',
                label: t('f.class'),
                plain: true,
                value: <EnrollmentText enrollment={enrollment} />,
              },
            ]),
        ...(enrollment?.schoolClass
          ? [
              {
                key: 'level',
                label: t('list.filterLevel'),
                plain: true,
                value: levelLabel(enrollment.level, locale),
              },
            ]
          : []),
        {
          key: 'matricule',
          label: t('f.matricule'),
          value: <MatriculeText value={student.matricule} />,
        },
        {
          key: 'age',
          label: t('detail.age'),
          plain: Boolean(student.birthDate),
          value: student.birthDate ? (
            t('detail.ageYears', { n: ageOn(student.birthDate, today) })
          ) : (
            <Missing />
          ),
        },
        {
          key: 'establishment',
          label: t('f.establishment'),
          plain: true,
          value: establishmentName(student.establishment, locale),
        },
        {
          key: 'status',
          label: t('f.status'),
          plain: true,
          value: <StatusBadge status={student.status} />,
        },
      ]}
    />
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
      <strong className="font-medium">{gaps.map((gap) => messages[gap]).join(' ')}</strong>
      <span>{t('warn.needed')}</span>
    </WarningCallout>
  );
}

/** The family: who to call first, then brothers and sisters. */
export function StudentFamily({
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
  const { family } = student;
  return (
    <>
      <Section
        title={familyName}
        testId="family-card"
        actions={
          <Link
            href={`/families/${family.id}`}
            prefetch={false}
            className={buttonVariants({ variant: 'outline' })}
            data-testid="open-family"
          >
            {t('detail.openFamily')}
          </Link>
        }
      >
        <ul
          className="flex flex-col divide-y"
          aria-label={t('detail.guardians')}
          data-testid="family-guardians"
        >
          {family.guardians.map((g) => (
            <GuardianRow key={g.id} guardian={g} />
          ))}
        </ul>
      </Section>
      <Section
        title={t('detail.siblings')}
        testId="siblings-section"
        actions={
          canAddSibling && (
            <Link
              href={`/students/new?familyId=${family.id}`}
              className={buttonVariants({ variant: 'outline' })}
              data-testid="add-sibling"
            >
              <PlusIcon data-icon="inline-start" />
              {t('action.addSibling')}
            </Link>
          )
        }
      >
        {family.siblings.length === 0 ? (
          <p className="text-muted-foreground">{t('detail.noSiblings')}</p>
        ) : (
          <ul className="flex flex-col divide-y" data-testid="siblings">
            {family.siblings.map((c, i) => (
              <ChildRow
                key={c.id ?? `out-${i}`}
                child={c}
                showEstablishment={showEstablishment}
                testId={c.inScope ? 'sibling-in-scope' : 'sibling-out-of-scope'}
              />
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

/** Names in both scripts side by side, then what is not already under the title. */
export function StudentIdentity({ student }: { student: StudentDetail }) {
  const t = useTranslations('students');
  const locale = useLocale();
  const rows: Array<[string, string | null | undefined, string | null | undefined]> = [
    [t('detail.lastName'), student.lastNameFr, student.lastNameAr],
    [t('detail.firstName'), student.firstNameFr, student.firstNameAr],
  ];
  return (
    <Section title={t('detail.identity')} testId="identity-card">
      <Table className="table-fixed [&_:is(th,td):first-child]:ps-0">
        <TableHeader>
          <TableRow>
            <TableCell className="w-1/4" />
            <TableHead scope="col">{t('reg.namesFr')}</TableHead>
            <TableHead scope="col">{t('reg.namesAr')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(([label, fr, ar]) => (
            <TableRow key={label}>
              <TableHead scope="row" className="whitespace-normal">
                {label}
              </TableHead>
              <NameCell value={fr} script="fr" />
              <NameCell value={ar} script="ar" />
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <DataList className="border-t pt-2.5">
        <DataRow label={t('f.birthDate')}>
          {student.birthDate ? formatPlainDate(student.birthDate, locale) : <Missing />}
        </DataRow>
        <DataRow label={t('f.gender')}>
          {student.gender ? t(`gender.${student.gender}`) : <Missing />}
        </DataRow>
        <DataRow label={t('f.notes')} stacked={Boolean(student.notes)}>
          {student.notes ? (
            <span dir="auto" className="block font-normal whitespace-pre-line">
              {student.notes}
            </span>
          ) : (
            <span className="font-normal">{t('detail.noNotes')}</span>
          )}
        </DataRow>
      </DataList>
    </Section>
  );
}

function NameCell({ value, script }: { value?: string | null; script: Script }) {
  return (
    <TableCell className="wrap-break-word">
      {value ? (
        <bdi {...scriptAttrs(script)} className="ar-text">
          {value}
        </bdi>
      ) : (
        <Missing />
      )}
    </TableCell>
  );
}

function Missing() {
  const t = useTranslations('students');
  return (
    <span
      className="inline-flex items-center gap-1 font-normal text-warning"
      data-testid="not-provided"
    >
      <TriangleAlertIcon className="size-3.5 shrink-0" aria-hidden />
      {t('common.notProvided')}
    </span>
  );
}
