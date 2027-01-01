'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  SHEET_CONTENT,
  SHEET_FOOTER,
  TALL_BODY,
  TALL_CONTENT,
  TALL_FOOTER,
  TALL_FORM,
  TALL_HEADER,
} from '@/components/bottom-sheet';
import { ChoiceLabel } from '@/components/ChoiceLabel';
import { Notice } from '@/components/Notice';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { ClassName } from '@/features/enrollment/components/bits';
import { label } from '@/features/setup/catalog-label';
import { nameTag, shownName } from '@/features/staff/components/bits';
import { StaffFailure } from '@/features/staff/components/StaffFailure';
import type { StaffMember } from '@/features/staff/types';
import { useStaffAction } from '@/features/staff/use-staff-action';
import { levelSubjectsHref } from '@/features/subjects/hrefs';
import { subjectName } from '@/features/subjects/names';
import { Link } from '@/i18n/navigation';
import type { classSubjects, setTeacherSubjects } from '../actions';
import type { ClassSubject, TeacherClass, TeacherSchool } from '../types';

const ltr = (chunks: ReactNode) => <bdi dir="ltr">{chunks}</bdi>;

export type ClassAsked = Pick<TeacherClass, 'schoolClassId' | 'name' | 'level'>;

/** What a teacher gives in one class, and in their other classes of the same level (F-201 AC-13 to AC-17). */
export function ChooseSubjectsDialog({
  tenantId,
  member,
  school,
  schoolClass,
  load,
  save,
  onDone,
  onClose,
}: {
  tenantId: string;
  member: StaffMember;
  school: TeacherSchool;
  schoolClass: ClassAsked;
  load: typeof classSubjects;
  save: typeof setTeacherSubjects;
  onDone: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('subjects');
  const tStaff = useTranslations('staff');
  const tTeachers = useTranslations('teaching.teachers');
  const locale = useLocale();
  const { pending, failure, run } = useStaffAction();
  const yearId = school.data?.academicYearId ?? '';
  const [subjects, setSubjects] = useState<ClassSubject[] | 'failed' | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [also, setAlso] = useState<ReadonlySet<string>>(new Set());
  const asked = useRef({
    tenantId,
    load,
    school: school.id,
    yearId,
    id: schoolClass.schoolClassId,
  });
  const userId = useRef(member.userId);
  useEffect(() => {
    let live = true;
    const q = asked.current;
    const path = { establishmentId: q.school, academicYearId: q.yearId, schoolClassId: q.id };
    void q.load(q.tenantId, path).then((found) => {
      if (!live) return;
      setSubjects(found ?? 'failed');
      const mine = (found ?? []).filter((s) =>
        s.teachers.some((teacher) => teacher.userId === userId.current),
      );
      setChosen(new Set(mine.map((s) => s.levelSubjectId)));
    });
    return () => {
      live = false;
    };
  }, []);

  const list = Array.isArray(subjects) ? subjects : [];
  const all = list.length > 0 && chosen.size === list.length;
  const others = (school.data?.classes ?? []).filter(
    (c) => c.level.id === schoolClass.level.id && c.schoolClassId !== schoolClass.schoolClassId,
  );
  const toggled = (before: ReadonlySet<string>, id: string, on: boolean) => {
    const after = new Set(before);
    if (on) after.add(id);
    else after.delete(id);
    return after;
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    run(
      () =>
        save(
          tenantId,
          { userId: member.userId, establishmentId: school.id },
          { schoolClassIds: [schoolClass.schoolClassId, ...also], levelSubjectIds: [...chosen] },
        ),
      onDone,
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={tStaff('close')}
        className={`${SHEET_CONTENT} ${TALL_CONTENT} sm:max-w-xl`}
        data-testid="choose-subjects-dialog"
      >
        <DialogHeader className={TALL_HEADER}>
          <DialogTitle className="text-lg leading-snug font-semibold">
            {t.rich('teacher.title', {
              name: shownName(member),
              className: schoolClass.name,
              b: nameTag,
              ltr,
            })}
          </DialogTitle>
          <p className="text-muted-foreground">
            {label(schoolClass.level, locale)}
            {tTeachers('separator')}
            <bdi dir="ltr">{school.data?.academicYearLabel}</bdi>
          </p>
        </DialogHeader>
        <form noValidate onSubmit={submit} className={TALL_FORM}>
          <div className={TALL_BODY}>
            {subjects === null && (
              <p role="status" className="text-muted-foreground">
                {t('teacher.loading')}
              </p>
            )}
            {subjects === 'failed' && (
              <Notice tone="destructive" role="alert" testId="choose-subjects-error">
                {t('teacher.loadError')}
              </Notice>
            )}
            {Array.isArray(subjects) && list.length === 0 && (
              <p data-testid="choose-subjects-none">{t('teacher.noSubjects')}</p>
            )}
            {list.length > 0 && (
              <>
                <ChoiceLabel className="py-2">
                  <Checkbox
                    name="all"
                    checked={all}
                    indeterminate={chosen.size > 0 && !all}
                    onCheckedChange={(on) =>
                      setChosen(new Set(on ? list.map((s) => s.levelSubjectId) : []))
                    }
                    data-testid="choose-all-subjects"
                  />
                  <span className="flex flex-col">
                    <span className="font-medium">{t('teacher.all')}</span>
                    <span className="text-[0.8125rem] text-muted-foreground">
                      {t('teacher.allHelp')}
                    </span>
                  </span>
                </ChoiceLabel>
                <div className="grid gap-2 sm:grid-cols-2">
                  {list.map((s) => {
                    const colleagues = s.teachers.filter((c) => c.userId !== member.userId);
                    return (
                      <ChoiceLabel key={s.levelSubjectId} data-testid="choose-subject">
                        <Checkbox
                          name="levelSubjectIds"
                          value={s.levelSubjectId}
                          checked={chosen.has(s.levelSubjectId)}
                          onCheckedChange={(on) =>
                            setChosen((before) => toggled(before, s.levelSubjectId, on))
                          }
                        />
                        <span className="flex min-w-0 flex-col">
                          <span className="font-medium">{subjectName(s.names, locale)}</span>
                          {colleagues.length > 0 && (
                            <span className="text-[0.8125rem] text-muted-foreground">
                              {t('teacher.already', {
                                names: colleagues
                                  .map((c) => c.displayName || c.email || tTeachers('noName'))
                                  .join(tTeachers('separator')),
                              })}
                            </span>
                          )}
                        </span>
                      </ChoiceLabel>
                    );
                  })}
                </div>
                {others.length > 0 && (
                  <FieldSet className="gap-2 border-t pt-4">
                    <FieldLegend variant="label">{t('teacher.also')}</FieldLegend>
                    <div className="flex flex-wrap gap-2">
                      {others.map((c) => (
                        <ChoiceLabel
                          key={c.schoolClassId}
                          look="chip"
                          className="min-h-10 font-medium"
                          data-testid="choose-also"
                        >
                          <Checkbox
                            name="also"
                            value={c.schoolClassId}
                            checked={also.has(c.schoolClassId)}
                            onCheckedChange={(on) =>
                              setAlso((before) => toggled(before, c.schoolClassId, on))
                            }
                          />
                          <ClassName name={c.name} />
                        </ChoiceLabel>
                      ))}
                    </div>
                  </FieldSet>
                )}
              </>
            )}
            <StaffFailure failure={failure} />
          </div>
          <DialogFooter className={`${SHEET_FOOTER} ${TALL_FOOTER}`}>
            <Button type="button" variant="outline" onClick={onClose}>
              {list.length > 0 ? t('cancel') : tStaff('close')}
            </Button>
            {list.length > 0 && (
              <Button type="submit" disabled={pending} data-testid="choose-subjects-submit">
                {pending ? tStaff('saving') : t('teacher.submit', { n: chosen.size })}
              </Button>
            )}
            {Array.isArray(subjects) && list.length === 0 && (
              <Link
                href={levelSubjectsHref(school.id, schoolClass.level.id, yearId)}
                className={buttonVariants()}
                data-testid="choose-subjects-level"
              >
                {t('teacher.openLevel')}
              </Link>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
