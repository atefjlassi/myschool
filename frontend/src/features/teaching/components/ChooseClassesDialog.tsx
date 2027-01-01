'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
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
import { Button } from '@/components/ui/button';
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
import { LevelDisc } from '@/features/enrollment/components/LevelDisc';
import { label } from '@/features/setup/catalog-label';
import { nameTag, shownName } from '@/features/staff/components/bits';
import { StaffFailure } from '@/features/staff/components/StaffFailure';
import type { StaffMember } from '@/features/staff/types';
import { useStaffAction } from '@/features/staff/use-staff-action';
import type { addTeacherClasses } from '../actions';
import type { TeacherSchool } from '../types';

/** Gives one or several classes of the current school year to a teacher (F-111 AC-6 to AC-8). */
export function ChooseClassesDialog({
  tenantId,
  member,
  school,
  showSchool,
  add,
  onDone,
  onClose,
}: {
  tenantId: string;
  member: StaffMember;
  school: TeacherSchool;
  showSchool: boolean;
  add: typeof addTeacherClasses;
  onDone: (schoolClassIds: string[]) => void;
  onClose: () => void;
}) {
  const t = useTranslations('teaching.choose');
  const tStaff = useTranslations('staff');
  const locale = useLocale();
  const { pending, failure, run } = useStaffAction();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [missing, setMissing] = useState(false);
  const had = new Set(school.data?.classes.map((c) => c.schoolClassId));
  const levels = school.levels.filter((l) => l.classes.length > 0);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (chosen.size === 0) return setMissing(true);
    run(
      () => add(tenantId, { userId: member.userId, establishmentId: school.id }, [...chosen]),
      () => onDone([...chosen]),
    );
  }

  function toggle(id: string, on: boolean) {
    setMissing(false);
    setChosen((before) => {
      const after = new Set(before);
      if (on) after.add(id);
      else after.delete(id);
      return after;
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={tStaff('close')}
        className={`${SHEET_CONTENT} ${TALL_CONTENT}`}
        data-testid="choose-classes-dialog"
      >
        <DialogHeader className={TALL_HEADER}>
          <DialogTitle className="text-lg leading-snug font-semibold">
            {t.rich('title', { name: shownName(member), b: nameTag })}
          </DialogTitle>
          <p className="text-muted-foreground">
            {showSchool && (
              <>
                <bdi>{school.label}</bdi>
                {t('separator')}
              </>
            )}
            <bdi dir="ltr">{school.data?.academicYearLabel}</bdi>
          </p>
        </DialogHeader>
        <form noValidate onSubmit={submit} className={TALL_FORM}>
          <div className={TALL_BODY}>
            {levels.length === 0 && <p data-testid="choose-classes-none">{t('noClass')}</p>}
            {levels.map(({ level, classes }) => (
              <FieldSet key={level.id} className="gap-2">
                <FieldLegend variant="label">
                  <span className="flex items-center gap-2">
                    <LevelDisc level={level.shortCode}>{level.shortCode}</LevelDisc>
                    {label(level, locale)}
                  </span>
                </FieldLegend>
                <div className="flex flex-wrap gap-2">
                  {classes.map((c) => (
                    <ChoiceLabel
                      key={c.id}
                      look="chip"
                      className="min-h-10 font-medium"
                      data-testid="choose-class"
                    >
                      <Checkbox
                        name="schoolClassIds"
                        value={c.id}
                        checked={had.has(c.id) || chosen.has(c.id)}
                        disabled={had.has(c.id)}
                        onCheckedChange={(on) => toggle(c.id, on)}
                        aria-invalid={missing ? true : undefined}
                        aria-describedby={missing ? 'choose-classes-error' : undefined}
                      />
                      <ClassName name={c.name} />
                    </ChoiceLabel>
                  ))}
                </div>
              </FieldSet>
            ))}
            <StaffFailure failure={failure} />
          </div>
          {/* Not in the part that scrolls: always in sight, above the buttons. */}
          {missing ? (
            <p
              id="choose-classes-error"
              role="alert"
              className="shrink-0 border-t px-4 py-3 font-medium text-destructive"
              data-testid="choose-classes-error"
            >
              {t('missing')}
            </p>
          ) : (
            levels.length > 0 && (
              <p className="shrink-0 border-t px-4 py-3 text-muted-foreground">
                {had.size > 0 && `${t('had')} `}
                {t('atOnce')}
              </p>
            )
          )}
          <DialogFooter className={`${SHEET_FOOTER} ${TALL_FOOTER}`}>
            <Button type="button" variant="outline" onClick={onClose}>
              {tStaff('close')}
            </Button>
            {levels.length > 0 && (
              <Button type="submit" disabled={pending} data-testid="choose-classes-submit">
                {pending ? tStaff('saving') : t('submit', { n: chosen.size })}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
