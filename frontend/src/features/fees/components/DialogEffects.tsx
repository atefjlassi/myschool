'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { Button } from '@/components/ui/button';
import { useBff } from '@/features/enrollment/use-bff';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import type { RunningFees } from '@/features/students/types';
import { addDays, formatPlainDate, isPlainDate, todayInTunis } from '@/lib/dates';
import { formatDifference, formatMoney, isZero } from '@/lib/money';
import { monthName } from '../plan';
import { between } from '../student';
import type { FeePlan, FeeRhythm, StudentFeeEffect, StudentFeeRef } from '../types';
import { feeName, Row } from './bits';
import { BeforeAfter, type StudentEffect, StudentEffectBox, useStudentEffect } from './effect';
import { type PaidField, paidInput, PaidMonths } from './PaidMonths';

/**
 * Effect on the fees inside the dialogs of F-103 (F-104 AC-31 to AC-39). They inform: a calculation
 * that failed never blocks the action itself.
 */
type Running = RunningFees & { studentId: string };

const hint = 'text-sm text-gray-600 dark:text-gray-400';

/** No amount at all: the plan is not active, there is nothing to say. */
const nothing = (e: StudentFeeEffect) =>
  isZero(e.totalBefore) &&
  isZero(e.totalAfter) &&
  e.subscriptionsEnded === 0 &&
  !e.priceMissing &&
  !e.paidInstallments?.length;

/** What stays due and what is cancelled (AC-35, AC-37). */
function DepartureRows({ effect, date }: { effect: StudentFeeEffect; date: string }) {
  const t = useTranslations('fees');
  const locale = useLocale();
  return (
    <>
      <Row
        label={t('effect.staysDue', { date: formatPlainDate(date, locale) })}
        testId="effect-stays"
      >
        {formatMoney(effect.staysDue, locale)}
      </Row>
      <Row label={t('effect.cancelled')} testId="effect-cancelled">
        {formatMoney(effect.cancelled, locale)}
      </Row>
      {effect.subscriptionsEnded > 0 && (
        <Row label={t('effect.subscriptions')} testId="effect-subscriptions">
          {effect.subscriptionsEnded}
        </Row>
      )}
    </>
  );
}

export function ArchiveEffect({
  running,
  date,
  paid,
}: {
  running: Running;
  date: string;
  paid: PaidField;
}) {
  const t = useTranslations('fees');
  const effect = useStudentEffect(
    running,
    isPlainDate(date) ? { action: 'ARCHIVE', date, ...paidInput(paid.value) } : null,
  );
  const none = !!effect.effect && nothing(effect.effect);
  if (none && running.laterYears.length === 0) return null;
  return (
    <>
      {!none && (
        <StudentEffectBox state={effect}>
          {(e) => <DepartureRows effect={e} date={date} />}
        </StudentEffectBox>
      )}
      {effect.effect && (
        <p className={hint}>
          {!none && t('effect.wholePeriod')}
          {running.laterYears.map((year) => (
            <span key={year} className="block">
              {t('effect.laterYear', { year: `\u2066${year}\u2069` })}
            </span>
          ))}
        </p>
      )}
      <PaidMonths state={effect} canDecide={!!running.canDecide} field={paid} />
    </>
  );
}

export type MoveTarget = { establishmentId: string; levelId: string };

/** The old school keeps the current period; the new one starts with the next (AC-35). */
export function MoveEffect({
  running,
  target,
  chargeRegistration,
  onChargeRegistration,
  paid,
}: {
  running: Running;
  target: MoveTarget;
  chargeRegistration: boolean;
  onChargeRegistration: (value: boolean) => void;
  /** Missing: nothing to choose here. */
  paid?: PaidField;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const effect = useStudentEffect(running, {
    action: 'CHANGE_ESTABLISHMENT',
    establishmentId: target.establishmentId,
    ...(target.levelId ? { offeredLevelId: target.levelId } : {}),
    ...(paid ? paidInput(paid.value) : {}),
  });
  const e = effect.effect;
  if (e && nothing(e) && !e.newEstablishmentPeriodAmount && !e.newEstablishmentRegistrationFee) {
    return null;
  }
  return (
    <>
      <StudentEffectBox state={effect}>
        {(x) => (
          <>
            {/* The last day in the old school is yesterday. */}
            <DepartureRows effect={x} date={addDays(todayInTunis(), -1)} />
            {x.newEstablishmentPeriodAmount && (
              <Row
                label={`${t('effect.newSchool')} : ${t('effect.newTuition')}`}
                testId="effect-new"
              >
                {formatMoney(x.newEstablishmentPeriodAmount, locale)}
              </Row>
            )}
          </>
        )}
      </StudentEffectBox>
      {e?.priceMissing && <LevelMissing />}
      {e?.newEstablishmentPeriodAmount && <p className={hint}>{t('effect.newNext')}</p>}
      {e?.newEstablishmentRegistrationFee && (
        <Check
          checked={chargeRegistration}
          onChange={onChargeRegistration}
          testId="charge-registration"
        >
          {t('effect.chargeRegistration', {
            amount: formatMoney(e.newEstablishmentRegistrationFee, locale),
          })}
        </Check>
      )}
      {paid && <PaidMonths state={effect} canDecide={!!running.canDecide} field={paid} />}
      {e && !e.blockedBy && <p className={hint}>{t('paid.creditStays')}</p>}
    </>
  );
}

function LevelMissing() {
  const t = useTranslations('fees');
  return (
    <p
      role="note"
      data-testid="effect-level-missing"
      className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
    >
      {t('effect.levelMissing')}
    </p>
  );
}

function Check({
  checked,
  onChange,
  testId,
  children,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <input
        type="checkbox"
        className="size-4.5 shrink-0"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        data-testid={testId}
      />
      <span>{children}</span>
    </label>
  );
}

// ------------------------------------------------------------------ change of level (AC-31…AC-34)

/** The fee plan of a year, asked by a dialog; `null` while loading, without a plan or on failure (see `status`). */
export function useFeePlan(ref: { establishmentId: string; academicYearId: string } | null) {
  const answer = useBff<{ plan: FeePlan | null }>(
    '/bff/fee-plan',
    ref && { establishmentId: ref.establishmentId, academicYearId: ref.academicYearId },
  );
  return { status: answer.status, plan: answer.data?.plan ?? null };
}

/** What the user chose about the fees, sent with the change. */
export type LevelFees = {
  /** `null`: the periods that start on or after the date (AC-32). */
  fromMonth: string | null;
  onceFeeIds: string[];
};
export const NO_LEVEL_FEES: LevelFees = { fromMonth: null, onceFeeIds: [] };

export function LevelEffect({
  feeRef,
  plan,
  sameLevel,
  levelId,
  date,
  fromStart,
  months,
  value,
  onChange,
  paid,
}: {
  feeRef: StudentFeeRef;
  plan: FeePlan;
  sameLevel: boolean;
  levelId: string;
  /** Date of the change; empty before the year starts. */
  date?: string;
  /** The change replaces the first level: it counts from the first period. */
  fromStart: boolean;
  /** Months of the school year. */
  months: string[];
  value: LevelFees;
  onChange: (value: LevelFees) => void;
  /** Missing: nothing to choose here. */
  paid?: PaidField;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const effect = useStudentEffect(
    feeRef,
    sameLevel || (date && !isPlainDate(date))
      ? null
      : {
          action: 'CHANGE_LEVEL',
          offeredLevelId: levelId,
          ...(date ? { date } : {}),
          ...(value.fromMonth ? { fromMonth: value.fromMonth } : {}),
          ...(value.onceFeeIds.length > 0 ? { onceFeeIds: value.onceFeeIds } : {}),
          ...(paid ? paidInput(paid.value) : {}),
        },
  );
  // Ticking one asks again: the list stays on the screen meanwhile.
  const [onceFees, setOnceFees] = useState<StudentFeeEffect['onceFees']>([]);
  if (effect.effect && effect.effect.onceFees !== onceFees) setOnceFees(effect.effect.onceFees);
  if (sameLevel) {
    return (
      <p role="note" className={hint} data-testid="effect-same-level">
        {t('effect.sameLevel')}
      </p>
    );
  }
  const options = between(months, plan.billingStartMonth);
  const tuition = plan.fees.find((f) => f.kind === 'TUITION' && f.rhythm !== 'ONCE');
  const e = effect.effect;
  return (
    <>
      {plan.canEdit && !fromStart && options.length > 0 && (
        <FieldSelect
          id="cc-fees-from"
          label={t('effect.newPriceFrom')}
          value={value.fromMonth ?? ''}
          placeholder={t('effect.nextPeriod')}
          options={options.map((m) => ({ value: m, label: monthName(m, locale) }))}
          onValueChange={(m) => onChange({ ...value, fromMonth: m || null })}
          hint={value.fromMonth ? undefined : t('effect.nextPeriodHelp')}
          data-testid="cc-fees-from"
        />
      )}
      {e?.priceMissing && <LevelMissing />}
      <StudentEffectBox state={effect}>
        {(x) => (
          <>
            {x.periodAmountAfter && tuition && (
              <PeriodRow effect={x} fee={feeName(tuition, locale)} rhythm={tuition.rhythm} />
            )}
            <Row
              label={
                x.firstPeriodStart
                  ? t('effect.fromMonth', {
                      month: monthName(x.firstPeriodStart.slice(0, 7), locale),
                    })
                  : t('effect.difference')
              }
              testId="effect-difference"
            >
              <strong className="font-semibold">{formatDifference(x.difference, locale)}</strong>
            </Row>
            <Row label={t('effect.total')} testId="effect-total">
              <BeforeAfter before={x.totalBefore} after={x.totalAfter} />
            </Row>
            {!fromStart && <Row label={t('effect.earlier')}>{t('effect.unchanged')}</Row>}
          </>
        )}
      </StudentEffectBox>
      {plan.canEdit && onceFees.length > 0 && (
        <fieldset data-testid="once-fees">
          <legend className="text-sm font-medium text-gray-700 dark:text-gray-400">
            {t('effect.onceTitle')}
          </legend>
          {onceFees.map((fee) => {
            const name = feeName(fee, locale);
            const money = (amount: string) => formatMoney(amount, locale);
            return (
              <Check
                key={fee.feeId}
                checked={value.onceFeeIds.includes(fee.feeId)}
                onChange={(on) =>
                  onChange({
                    ...value,
                    onceFeeIds: on
                      ? [...value.onceFeeIds, fee.feeId]
                      : value.onceFeeIds.filter((id) => id !== fee.feeId),
                  })
                }
                testId="once-fee"
              >
                {!fee.after
                  ? t('effect.onceRemove', { name, amount: money(fee.before ?? '0.000') })
                  : fee.before
                    ? t('effect.onceChange', {
                        name,
                        before: money(fee.before),
                        after: money(fee.after),
                      })
                    : t('effect.onceAdd', { name, amount: money(fee.after) })}
              </Check>
            );
          })}
        </fieldset>
      )}
      {paid && <PaidMonths state={effect} canDecide={plan.canEdit} field={paid} newLevel />}
    </>
  );
}

function PeriodRow({
  effect,
  fee,
  rhythm,
}: {
  effect: StudentFeeEffect;
  fee: string;
  rhythm: FeeRhythm;
}) {
  const t = useTranslations('fees');
  return (
    <Row label={t(`effect.period.${rhythm}`, { fee })} testId="effect-period">
      <BeforeAfter before={effect.periodAmountBefore} after={effect.periodAmountAfter!} />
    </Row>
  );
}

// ------------------------------------------------------------------ cancel the enrollment (AC-39)

/** Refused in the dialog itself, with what to do; otherwise what disappears. */
export function CancelEffect({ state }: { state: StudentEffect }) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const { effect } = state;
  if (state.status === 'loading') {
    return (
      <p role="status" className={hint}>
        {t('effect.loading')}
      </p>
    );
  }
  if (state.status === 'failed') {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <p role="alert">{t('effect.failed')}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-md:h-11"
          onClick={state.retry}
        >
          {t('effect.retry')}
        </Button>
      </div>
    );
  }
  if (!effect) return null;
  if (effect.blockedBy) {
    const text =
      effect.blockedBy === 'enrollment.inUse'
        ? t('effect.enrollmentInUse')
        : effect.blockedBy === 'installment.alreadyDue'
          ? t('effect.enrollmentDue')
          : null;
    return text ? (
      <p
        role="alert"
        data-testid="cancel-blocked"
        className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400"
      >
        {text}
      </p>
    ) : (
      <ActionErrorMessage code={effect.blockedBy} testId="cancel-blocked" />
    );
  }
  return isZero(effect.cancelled) ? null : (
    <p className="text-sm" data-testid="cancel-effect">
      {t('effect.allRemoved', { amount: formatMoney(effect.cancelled, locale) })}
    </p>
  );
}
