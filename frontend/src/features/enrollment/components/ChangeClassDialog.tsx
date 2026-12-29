'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { FieldSelect } from '@/components/FieldSelect';
import { FieldText } from '@/components/FieldText';
import { Notice } from '@/components/Notice';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FieldError, FieldLegend, FieldSet } from '@/components/ui/field';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  CancelEffect,
  LevelEffect,
  NO_LEVEL_FEES,
  useFeePlan,
} from '@/features/fees/components/DialogEffects';
import { useStudentEffect } from '@/features/fees/components/effect';
import { DECIDE_LATER, paidBlocked, paidInput } from '@/features/fees/components/PaidMonths';
import { monthsOf } from '@/features/fees/plan';
import type { StudentFeeRef } from '@/features/fees/types';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { label } from '@/features/setup/catalog-label';
import { ConfirmDialog } from '@/features/students/components/ConfirmDialog';
import { useStudentAction } from '@/features/students/use-student-action';
import { addDays, formatPlainDate, todayInTunis } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { cancelEnrollment, changeClass, enrollStudent } from '../actions';
import type { ClassOverviewClass, Enrollment } from '../types';
import { ClassName, PlacesBadge } from './bits';
import { CapacityWarning, isOverCapacity, usePlacementData } from './PlacementFields';

export type EnrollmentActions = {
  enroll: typeof enrollStudent;
  change: typeof changeClass;
  cancel: typeof cancelEnrollment;
};

/**
 * "Changer de classe" and "Inscrire en classe" (F-103 AC-1, AC-6, AC-8, AC-9): level, class with
 * its places, date. The current class stays in the history. A change offers "Annuler l'inscription
 * en classe", with its own confirmation.
 */
export function ChangeClassDialog({
  tenantId,
  student,
  establishmentId,
  enrollment,
  takenYearIds = [],
  stay = false,
  actions,
  onClose,
}: {
  tenantId: string;
  student: { id: string; name: string };
  establishmentId: string;
  /** The enrollment to change; `null` = a new one. */
  enrollment: Enrollment | null;
  /** Years the student is already enrolled in (new enrollment). */
  takenYearIds?: string[];
  /** Opened from a class page: come back to it. */
  stay?: boolean;
  actions: EnrollmentActions;
  onClose: () => void;
}) {
  const t = useTranslations('enrollment');
  const tFees = useTranslations('fees');
  const locale = useLocale();
  const current = enrollment?.placements[0] ?? null;
  const [yearId, setYearId] = useState(enrollment?.academicYearId);
  const [reloadKey, setReloadKey] = useState(0);
  const load = usePlacementData(establishmentId, yearId, reloadKey);
  const [pickedLevel, setPickedLevel] = useState<string | null>(null);
  /** `null`: nothing chosen yet; `''`: without a class. */
  const [classId, setClassId] = useState<string | null>(enrollment ? null : '');
  const [fromDate, setFromDate] = useState(todayInTunis);
  const [missing, setMissing] = useState<'level' | 'class' | null>(null);
  const [cancelling, setCancelling] = useState(false);
  /** Choices about the fees (F-104), for the level and date they were made with. */
  const [levelFees, setLevelFees] = useState(NO_LEVEL_FEES);
  const [paid, setPaid] = useState(DECIDE_LATER);
  const action = useStudentAction();

  const data = load.data;
  const years = (data?.years ?? []).filter((y) => enrollment || !takenYearIds.includes(y.id));
  // The current year is taken: propose the first free one.
  const wrongYear = !enrollment && data?.year && takenYearIds.includes(data.year.id);
  if (wrongYear && years.length > 0 && yearId !== years[0].id) setYearId(years[0].id);
  const year = data?.year ?? null;
  const ready = !!year && !wrongYear;
  const levelId = pickedLevel ?? current?.level.id ?? '';
  const level = data?.levels.find((l) => l.level.id === levelId);
  const sameLevel = levelId === current?.level.id;
  const choices = (level?.classes ?? []).filter(
    (c) => !(sameLevel && c.id === current?.schoolClass?.id),
  );
  const canBeWithoutClass = !(sameLevel && current && !current.schoolClass);
  const notStarted = !!year && year.startDate > todayInTunis();
  const over = !!classId && isOverCapacity(data?.levels ?? [], levelId, classId);
  const fieldErrors = action.failure?.fieldErrors ?? {};
  const ref = { tenantId, studentId: student.id, stay };
  const feeRef: StudentFeeRef | null = enrollment && {
    establishmentId,
    academicYearId: enrollment.academicYearId,
    studentId: student.id,
  };
  const { plan, status: planStatus } = useFeePlan(feeRef);
  const activePlan = plan?.status === 'ACTIVE' ? plan : null;
  const cancelEffect = useStudentEffect(
    cancelling ? feeRef : null,
    cancelling ? { action: 'CANCEL_ENROLLMENT' } : null,
  );
  const lastDay =
    current && enrollment && fromDate > current.fromDate && !notStarted
      ? addDays(fromDate, -1)
      : null;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!level) return setMissing('level');
    if (classId === null) return setMissing('class');
    setMissing(null);
    const form = {
      offeredLevelId: levelId,
      schoolClassId: classId,
      fromDate: notStarted ? undefined : fromDate,
      confirmOverCapacity: over,
    };
    const options = {
      onSuccess: onClose,
      // Someone took the last place, or closed the class: show the present state.
      onFailure: () => setReloadKey((k) => k + 1),
    };
    if (enrollment) {
      action.run(
        () =>
          actions.change({
            ...ref,
            ...form,
            enrollmentId: enrollment.id,
            version: enrollment.version,
            ...(activePlan && !sameLevel
              ? {
                  feesFromMonth: levelFees.fromMonth,
                  onceFeeIds: levelFees.onceFeeIds,
                  ...paidInput(paid),
                }
              : {}),
          }),
        options,
      );
    } else if (year) {
      action.run(() => actions.enroll({ ...ref, ...form, academicYearId: year.id }), options);
    }
  }

  if (cancelling && enrollment) {
    return (
      <ConfirmDialog
        open
        title={t('cancel.title', { name: student.name })}
        description={t('cancel.body', { year: `\u2066${enrollment.academicYearLabel}\u2069` })}
        confirmLabel={t('cancel.confirm')}
        destructive
        pending={action.pending}
        errorCode={action.failure?.code}
        onCancel={() => {
          action.setFailure(null);
          setCancelling(false);
        }}
        onConfirm={() =>
          action.run(
            () =>
              actions.cancel({ ...ref, enrollmentId: enrollment.id, version: enrollment.version }),
            { onSuccess: onClose },
          )
        }
        testId="cancel-enrollment-dialog"
        refused={!!cancelEffect.effect?.blockedBy}
      >
        <CancelEffect state={cancelEffect} />
      </ConfirmDialog>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t('close')}
        className={cn('max-h-[90dvh] overflow-y-auto sm:max-w-xl', SHEET_CONTENT)}
        data-testid="change-class-dialog"
      >
        <DialogHeader>
          <DialogTitle>{enrollment ? t('change.title') : t('enroll.title')}</DialogTitle>
          <DialogDescription>
            {current?.schoolClass
              ? t('change.current', {
                  name: student.name,
                  class: `\u2066${current.schoolClass.name}\u2069`,
                })
              : enrollment
                ? t('change.currentWithout', { name: student.name })
                : student.name}
          </DialogDescription>
        </DialogHeader>
        {load.status === 'error' || load.status === 'expired' ? (
          <Notice tone="destructive" role="alert" testId="change-class-load-error">
            {load.status === 'expired' ? t('sessionExpired') : t('loadError')}
          </Notice>
        ) : !ready ? (
          <p className="text-sm text-muted-foreground" role="status">
            {load.status === 'loading' ? t('loading') : t('noYear')}
          </p>
        ) : (
          <form noValidate className="flex flex-col gap-4" onSubmit={submit}>
            {action.failure?.code && action.failure.code !== 'class.overCapacity' && (
              <ActionErrorMessage
                code={action.failure.code}
                trigger={action.failure}
                testId="change-class-error"
              />
            )}
            {!enrollment && years.length > 1 && (
              <FieldSelect
                id="cc-year"
                label={t('fields.year')}
                value={year.id}
                onValueChange={(v) => {
                  setYearId(v);
                  setPickedLevel(null);
                  setClassId('');
                }}
                options={years.map((y) => ({ value: y.id, label: y.label }))}
                data-testid="cc-year"
              />
            )}
            <FieldSelect
              id="cc-level"
              label={t('fields.level')}
              required
              value={level ? levelId : ''}
              onValueChange={(v) => {
                setPickedLevel(v);
                setLevelFees(NO_LEVEL_FEES);
                setPaid(DECIDE_LATER);
                setClassId(enrollment ? null : '');
                setMissing(null);
              }}
              placeholder={t('fields.choose')}
              options={data!.levels.map((l) => ({
                value: l.level.id,
                label: label(l.level, locale),
              }))}
              error={missing === 'level' ? 'validation.required' : fieldErrors.offeredLevelId}
              data-testid="cc-level"
            />
            {level && (
              <FieldSet className="gap-2" data-testid="cc-classes">
                <FieldLegend variant="label">{t('fields.class')}</FieldLegend>
                <RadioGroup
                  name="cc-class"
                  value={classId}
                  onValueChange={(value) => {
                    setClassId(value as string);
                    setMissing(null);
                  }}
                >
                  {choices.map((c) => (
                    <ClassChoice key={c.id} schoolClass={c} />
                  ))}
                  {canBeWithoutClass && (
                    <label className={choiceClass}>
                      <RadioGroupItem value="" data-testid="cc-class-none" />
                      <span className="flex flex-col">
                        <span className="font-medium">{t('withoutClass')}</span>
                        <span className="text-muted-foreground">{t('change.later')}</span>
                      </span>
                    </label>
                  )}
                </RadioGroup>
                {(missing === 'class' || fieldErrors.schoolClassId) && (
                  <FieldError data-testid="cc-class-error">
                    {missing === 'class' ? t('change.pick') : t('change.classClosed')}
                  </FieldError>
                )}
              </FieldSet>
            )}
            {classId && <CapacityWarning level={level} classId={classId} />}
            {notStarted ? (
              <p className="text-sm text-muted-foreground" data-testid="cc-not-started">
                {t('fields.fromStart', { date: formatPlainDate(year.startDate, locale) })}
              </p>
            ) : (
              <FieldText
                id="cc-date"
                type="date"
                dir="ltr"
                className="text-start"
                label={t('fields.fromDate')}
                min={
                  current && current.fromDate > year.startDate ? current.fromDate : year.startDate
                }
                max={todayInTunis()}
                value={fromDate}
                onValueChange={(v) => {
                  setFromDate(v);
                  setLevelFees(NO_LEVEL_FEES);
                }}
                error={fieldErrors.fromDate}
                data-testid="cc-date"
              />
            )}
            {current?.schoolClass && lastDay && (
              <p className="text-sm text-muted-foreground" data-testid="cc-history">
                {t('change.history', {
                  class: `\u2066${current.schoolClass.name}\u2069`,
                  from: formatPlainDate(current.fromDate, locale),
                  to: formatPlainDate(lastDay, locale),
                })}
              </p>
            )}
            {feeRef && activePlan && level && current && (
              <LevelEffect
                key={levelId}
                feeRef={feeRef}
                plan={activePlan}
                sameLevel={sameLevel}
                levelId={levelId}
                date={notStarted ? undefined : fromDate}
                fromStart={
                  notStarted ||
                  (enrollment!.placements.length === 1 && fromDate <= current.fromDate)
                }
                months={monthsOf(year)}
                value={levelFees}
                onChange={setLevelFees}
                paid={{ value: paid, onChange: setPaid }}
              />
            )}
            {planStatus === 'error' && !sameLevel && (
              <p role="status" className="text-sm text-muted-foreground">
                {tFees('effect.planFailed')}
              </p>
            )}
            {fieldErrors.feesFromMonth && (
              <ActionErrorMessage code="request.invalid" testId="cc-fees-error" />
            )}
            <DialogFooter className={SHEET_FOOTER}>
              {enrollment?.allowedActions.includes('CANCEL') && (
                <Button
                  type="button"
                  variant="destructive"
                  className="md:me-auto"
                  onClick={() => {
                    action.setFailure(null);
                    setCancelling(true);
                  }}
                  data-testid="cc-cancel-enrollment"
                >
                  {t('cancel.action')}
                </Button>
              )}
              <Button type="button" variant="outline" onClick={onClose}>
                {t('dismiss')}
              </Button>
              <Button
                type="submit"
                disabled={action.pending || (!sameLevel && paidBlocked(paid))}
                data-testid="cc-save"
              >
                {action.pending
                  ? t('saving')
                  : over
                    ? t('capacity.confirm')
                    : enrollment
                      ? t('change.title')
                      : t('enroll.confirm')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

const choiceClass =
  'relative flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm has-data-checked:border-primary has-data-checked:bg-accent';

function ClassChoice({ schoolClass }: { schoolClass: ClassOverviewClass }) {
  const t = useTranslations('enrollment');
  return (
    <label className={choiceClass} data-testid={`cc-class-${schoolClass.name}`}>
      <RadioGroupItem value={schoolClass.id} />
      <span className="flex min-w-0 flex-1 flex-col">
        <ClassName name={schoolClass.name} className="self-start font-medium" />
        <span className="text-muted-foreground">
          {t('studentCount', { n: schoolClass.studentCount })}
        </span>
      </span>
      <PlacesBadge schoolClass={schoolClass} />
    </label>
  );
}
