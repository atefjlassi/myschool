'use client';

import { PencilIcon, PlusIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { Notice } from '@/components/Notice';
import { ResultToast } from '@/components/ResultToast';
import { Section } from '@/components/Section';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { ClassName } from '@/features/enrollment/components/bits';
import { LevelDisc } from '@/features/enrollment/components/LevelDisc';
import { label } from '@/features/setup/catalog-label';
import { nameTag, shownName } from '@/features/staff/components/bits';
import { StaffFailure } from '@/features/staff/components/StaffFailure';
import { Confirm } from '@/features/staff/components/StopDialog';
import type { StaffMember } from '@/features/staff/types';
import { useStaffAction } from '@/features/staff/use-staff-action';
import { subjectName } from '@/features/subjects/names';
import { formatDay } from '@/lib/dates';
import type {
  addTeacherClasses,
  classSubjects,
  removeTeacherClass,
  setTeacherSubjects,
} from '../actions';
import type { TeacherClass, TeacherSchool } from '../types';
import { ChooseClassesDialog } from './ChooseClassesDialog';
import { type ClassAsked, ChooseSubjectsDialog } from './ChooseSubjectsDialog';
import { RetryButton } from './RetryButton';

export type TeacherClassesActions = {
  add: typeof addTeacherClasses;
  remove: typeof removeTeacherClass;
  subjectsOf: typeof classSubjects;
  setSubjects: typeof setTeacherSubjects;
};

type Window =
  | { kind: 'add'; school: TeacherSchool }
  | { kind: 'remove'; school: TeacherSchool; schoolClass: TeacherClass }
  | { kind: 'subjects'; school: TeacherSchool; schoolClass: ClassAsked };

const ltr = (chunks: ReactNode) => <bdi dir="ltr">{chunks}</bdi>;

/** The class that was just given, from the list to choose from: the page is not up to date yet. */
function givenClass(school: TeacherSchool, id: string): ClassAsked | null {
  for (const { level, classes } of school.levels) {
    const found = classes.find((c) => c.id === id);
    if (found) return { schoolClassId: found.id, name: found.name, level };
  }
  return null;
}

/**
 * Classes of a teacher on their page in "Personnel" (F-111 AC-6), by school, with what they give in each one (F-201
 * AC-13).
 */
export function TeacherClassesCard({
  tenantId,
  member,
  schools,
  showSchools,
  readOnly,
  actions,
}: {
  tenantId: string;
  member: StaffMember;
  schools: readonly TeacherSchool[];
  /** The organization has several schools. */
  showSchools: boolean;
  readOnly: boolean;
  actions: TeacherClassesActions;
}) {
  const t = useTranslations('teaching.manage');
  const tSubjects = useTranslations('subjects');
  const [open, setOpen] = useState<Window | null>(null);
  const [done, setDone] = useState<{ text: string } | null>(null);
  const years = [...new Set(schools.flatMap((s) => s.data?.academicYearLabel ?? []))];
  const close = () => setOpen(null);
  const finish = (text: string) => {
    setDone({ text });
    close();
  };

  return (
    <Section
      testId="teacher-classes"
      title={
        <span className="flex flex-wrap items-baseline gap-x-2.5">
          {t('title')}
          {years.length === 1 && (
            <span className="font-sans text-sm font-normal text-muted-foreground">
              {t.rich('year', { year: years[0], ltr })}
            </span>
          )}
        </span>
      }
    >
      {schools.map((school) => (
        <SchoolClasses
          key={school.id}
          school={school}
          showSchool={showSchools}
          showYear={years.length > 1}
          canChange={!readOnly && school.data?.open === true}
          onAdd={() => setOpen({ kind: 'add', school })}
          onRemove={(schoolClass) => setOpen({ kind: 'remove', school, schoolClass })}
          onSubjects={(schoolClass) => setOpen({ kind: 'subjects', school, schoolClass })}
        />
      ))}
      {open?.kind === 'add' && (
        <ChooseClassesDialog
          tenantId={tenantId}
          member={member}
          school={open.school}
          showSchool={showSchools}
          add={actions.add}
          onDone={(ids) => {
            finish(t('done.added', { n: ids.length }));
            // One class: what is given in it is the next question.
            const schoolClass = ids.length === 1 ? givenClass(open.school, ids[0]) : null;
            if (schoolClass) setOpen({ kind: 'subjects', school: open.school, schoolClass });
          }}
          onClose={close}
        />
      )}
      {open?.kind === 'remove' && (
        <RemoveClassDialog
          tenantId={tenantId}
          member={member}
          school={open.school}
          schoolClass={open.schoolClass}
          remove={actions.remove}
          onDone={() => finish(t('done.removed', { name: open.schoolClass.name }))}
          onClose={close}
        />
      )}
      {open?.kind === 'subjects' && (
        <ChooseSubjectsDialog
          key={open.schoolClass.schoolClassId}
          tenantId={tenantId}
          member={member}
          school={open.school}
          schoolClass={open.schoolClass}
          load={actions.subjectsOf}
          save={actions.setSubjects}
          onDone={() => finish(tSubjects('teacher.done'))}
          onClose={close}
        />
      )}
      {done && (
        <ResultToast tone="success" text={done.text} trigger={done} testId="teacher-classes-done" />
      )}
    </Section>
  );
}

function SchoolClasses({
  school,
  showSchool,
  showYear,
  canChange,
  onAdd,
  onRemove,
  onSubjects,
}: {
  school: TeacherSchool;
  showSchool: boolean;
  showYear: boolean;
  canChange: boolean;
  onAdd: () => void;
  onRemove: (schoolClass: TeacherClass) => void;
  onSubjects: (schoolClass: TeacherClass) => void;
}) {
  const t = useTranslations('teaching.manage');
  const tSubjects = useTranslations('subjects.teacher');
  const locale = useLocale();
  const hydrated = useHydrated();
  const { data } = school;
  return (
    <div className="flex flex-col gap-2.5" data-testid="teacher-school">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 max-sm:flex-col max-sm:items-stretch">
        {showSchool && (
          <h3 className="font-semibold max-sm:text-base">
            <bdi>{school.label}</bdi>
            {showYear && data?.academicYearLabel && (
              <span className="ms-2 font-normal text-muted-foreground">
                {t.rich('year', { year: data.academicYearLabel, ltr })}
              </span>
            )}
          </h3>
        )}
        {canChange && (
          <Button
            variant="outline"
            className="max-sm:min-h-11 sm:ms-auto"
            disabled={!hydrated}
            onClick={onAdd}
            aria-label={showSchool ? t('addAt', { school: school.label }) : undefined}
            data-testid="teacher-classes-add"
          >
            <PlusIcon data-icon="inline-start" aria-hidden />
            {t('add')}
          </Button>
        )}
      </div>
      {!data ? (
        <Notice
          tone="destructive"
          role="alert"
          testId="teacher-classes-error"
          action={<RetryButton />}
        >
          {t('loadError')}
        </Notice>
      ) : data.classes.length === 0 ? (
        <div
          className="flex flex-col gap-0.5 rounded-xl border bg-card px-4 py-3.5"
          data-testid="teacher-classes-empty"
        >
          <span className="font-medium">{t('empty')}</span>
          <span className="text-muted-foreground">
            {data.open ? t('emptyHelp') : data.academicYearId ? t('yearEnded') : t('noYear')}
          </span>
        </div>
      ) : (
        <>
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {data.classes.map((c) => (
              <li
                key={c.schoolClassId}
                className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-4 py-2.5"
                data-testid="teacher-class"
              >
                <LevelDisc level={c.level.shortCode}>{c.level.shortCode}</LevelDisc>
                <span className="flex min-w-0 flex-1 basis-52 flex-col gap-1">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <ClassName name={c.name} className="text-base font-semibold break-words" />
                    <span className="text-muted-foreground">{label(c.level, locale)}</span>
                  </span>
                  <span className="text-muted-foreground">
                    {t.rich('since', { date: formatDay(c.since), ltr })}
                  </span>
                  <span className="flex flex-wrap gap-1.5" data-testid="teacher-class-subjects">
                    {c.subjects?.length ? (
                      c.subjects.map((s) => (
                        <Badge key={s.levelSubjectId} variant="secondary">
                          {subjectName(s.names, locale)}
                        </Badge>
                      ))
                    ) : (
                      <Badge variant="warning">{tSubjects('toSay')}</Badge>
                    )}
                  </span>
                </span>
                {canChange && (
                  <span className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
                    <Button
                      variant="outline"
                      className="max-sm:min-h-11"
                      disabled={!hydrated}
                      onClick={() => onSubjects(c)}
                      aria-label={tSubjects(c.subjects?.length ? 'editOne' : 'chooseOne', {
                        name: c.name,
                      })}
                      data-testid="teacher-class-choose"
                    >
                      {c.subjects?.length ? (
                        <>
                          <PencilIcon data-icon="inline-start" aria-hidden />
                          {tSubjects('edit')}
                        </>
                      ) : (
                        tSubjects('choose')
                      )}
                    </Button>
                    <Button
                      variant="outline"
                      className="max-sm:min-h-11"
                      disabled={!hydrated}
                      onClick={() => onRemove(c)}
                      aria-label={t('removeOne', { name: c.name })}
                      data-testid="teacher-class-remove"
                    >
                      {t('remove')}
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          {!data.open && <p className="text-muted-foreground">{t('yearEnded')}</p>}
        </>
      )}
    </div>
  );
}

/** What the teacher no longer sees, and what is left in this school. */
function RemoveClassDialog({
  tenantId,
  member,
  school,
  schoolClass,
  remove,
  onDone,
  onClose,
}: {
  tenantId: string;
  member: StaffMember;
  school: TeacherSchool;
  schoolClass: TeacherClass;
  remove: typeof removeTeacherClass;
  onDone: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('teaching.manage');
  const tStaff = useTranslations('staff');
  const { pending, failure, run } = useStaffAction();
  const name = shownName(member);
  const left = (school.data?.classes ?? []).filter(
    (c) => c.schoolClassId !== schoolClass.schoolClassId,
  );
  const teacher = { userId: member.userId, establishmentId: school.id };
  return (
    <Confirm
      title={t.rich('removeTitle', { name, className: schoolClass.name, b: nameTag, ltr })}
      confirm={pending ? tStaff('saving') : t('remove')}
      pending={pending}
      onConfirm={() => run(() => remove(tenantId, teacher, schoolClass.schoolClassId), onDone)}
      onClose={onClose}
      testId="remove-class-dialog"
    >
      <p>
        {t.rich('removeText', { name, className: schoolClass.name, b: nameTag, ltr })}{' '}
        {t.rich('left', {
          n: left.length,
          school: school.label,
          b: nameTag,
          list: () =>
            left.map((c, i) => (
              <span key={c.schoolClassId}>
                {i > 0 && t('separator')}
                <ClassName name={c.name} />
              </span>
            )),
        })}
      </p>
      <StaffFailure failure={failure} />
    </Confirm>
  );
}
