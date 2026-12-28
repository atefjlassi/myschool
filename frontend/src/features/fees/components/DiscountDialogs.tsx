'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { FieldTextarea } from '@/components/FieldTextarea';
import { FieldText } from '@/components/FieldText';
import { Checkbox } from '@/components/ui/checkbox';
import { FieldError } from '@/components/ui/field';
import { Label } from '@/components/ui/label';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { todayInTunis } from '@/lib/dates';
import { parseAmount } from '@/lib/money';
import { NO_DISCOUNT, parseRate, type TypedDiscount } from '../plan';
import { addMonths, between, pickMonth } from '../student';
import type { giveDiscount } from '../student-actions';
import type {
  DiscountChild,
  DiscountValue,
  FeePlan,
  FeeRhythm,
  StudentDiscount,
  StudentFeeEffectRequest,
  StudentFeeRef,
} from '../types';
import { feeName, MonthSelect, Row } from './bits';
import {
  BeforeAfter,
  FeeFormDialog,
  StudentEffectBox,
  TotalRows,
  useStudentEffect,
} from './effect';

const REASON_MAX = 200;

/** Required reason of a discount or a correction, with the privacy hint (rule 9). */
export function ReasonField({
  id,
  value,
  onChange,
  missing,
  error,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  missing: boolean;
  error?: string;
}) {
  const t = useTranslations('fees');
  return (
    <FieldTextarea
      id={id}
      label={t('reason')}
      required
      value={value}
      onValueChange={onChange}
      hint={t('reasonHint')}
      maxLength={REASON_MAX}
      error={missing ? 'validation.required' : error}
      errorMessage={missing ? t('reasonRequired') : undefined}
      data-testid={id}
    />
  );
}

/** What another child of the family pays for this fee, before and after. */
function ChildEffect({
  child,
  request,
  label,
  onOk,
}: {
  child: DiscountChild;
  request: StudentFeeEffectRequest;
  /** "Scolarité, par mois", with the rhythm of their school. */
  label: string;
  /** The button waits for every child. */
  onOk: (studentId: string, ok: boolean) => void;
}) {
  const t = useTranslations('fees');
  const state = useStudentEffect(child, request);
  const { studentId } = child;
  useEffect(() => {
    onOk(studentId, state.ok);
    return () => onOk(studentId, false);
  }, [onOk, studentId, state.ok]);
  return (
    <StudentEffectBox
      state={state}
      title={t('effect.titleFor', { name: child.name })}
      testId="child-effect"
    >
      {(e) => <PeriodAndTotal effect={e} label={label} />}
    </StudentEffectBox>
  );
}

function PeriodAndTotal({
  effect,
  label,
}: {
  effect: Parameters<typeof TotalRows>[0]['effect'];
  label: string;
}) {
  return (
    <>
      {effect.periodAmountAfter && (
        <Row label={label} testId="effect-period">
          <BeforeAfter before={effect.periodAmountBefore} after={effect.periodAmountAfter} />
        </Row>
      )}
      <TotalRows effect={effect} />
    </>
  );
}

/** "Remise individuelle" (AC-28, AC-29): one fee, % or DT, months, reason; also for a brother. */
export function IndividualDiscountDialog({
  tenantId,
  familyId,
  feeRef,
  plan,
  feeIds,
  siblings,
  months,
  action,
  onClose,
  onDone,
}: {
  tenantId: string;
  familyId: string;
  feeRef: StudentFeeRef;
  plan: FeePlan;
  /** The fees this student has. */
  feeIds: ReadonlySet<string>;
  siblings: DiscountChild[];
  months: string[];
  action: typeof giveDiscount;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const fees = plan.fees.filter((f) => feeIds.has(f.id));
  const options = between(months, plan.billingStartMonth);
  const last = months.at(-1)!;
  const [form, setForm] = useState({
    feeId: (fees.find((f) => f.kind === 'TUITION') ?? fees[0])?.id ?? '',
    from: pickMonth(options, addMonths(todayInTunis().slice(0, 7), 1)),
    to: last,
    reason: '',
  });
  const [typed, setTyped] = useState<TypedDiscount>(NO_DISCOUNT);
  const [also, setAlso] = useState<ReadonlySet<string>>(new Set());
  const [dirty, setDirty] = useState(false);
  const [touched, setTouched] = useState(false);
  const [okChildren, setOkChildren] = useState<ReadonlySet<string>>(new Set());
  const [onOk] = useState(() => (studentId: string, ok: boolean) => {
    setOkChildren((x) => {
      if (x.has(studentId) === ok) return x;
      const next = new Set(x);
      if (ok) next.add(studentId);
      else next.delete(studentId);
      return next;
    });
  });
  const { pending, failure, run } = useSetupAction();
  const fee = fees.find((f) => f.id === form.feeId);
  const to = form.to < form.from ? form.from : form.to;
  const toMonth = to === last ? undefined : to;
  const number = typed.unit === 'RATE' ? parseRate(typed.text) : parseAmount(typed.text);
  const value: DiscountValue | null =
    number === null ? null : typed.unit === 'RATE' ? { rate: number } : { amount: number };
  const missingReason = touched && !form.reason.trim();
  const request = (feeId: string): StudentFeeEffectRequest => ({
    action: 'INDIVIDUAL_DISCOUNT',
    feeId,
    value,
    fromMonth: form.from,
    toMonth,
  });
  const effect = useStudentEffect(feeRef, value && fee ? request(fee.id) : null);
  const labelFor = (rhythm: FeeRhythm) =>
    fee ? t(`effect.period.${rhythm}`, { fee: feeName(fee, locale) }) : '';
  const offered = siblings.filter((c) => c.fees[form.feeId]);
  const chosen = offered.filter((c) => also.has(c.studentId));
  const ready = effect.ok && chosen.every((c) => okChildren.has(c.studentId));
  const set = (patch: Partial<typeof form>) => {
    setDirty(true);
    setForm((f) => ({ ...f, ...patch }));
  };

  function submit() {
    setTouched(true);
    if (!value || !fee) return document.getElementById('discount-value')?.focus();
    if (!form.reason.trim()) return document.getElementById('discount-reason')?.focus();
    if (!ready) return;
    run(
      () =>
        action({
          tenantId,
          familyId,
          children: [
            {
              studentId: feeRef.studentId,
              academicYearId: feeRef.academicYearId,
              feeId: fee.id,
            },
            ...chosen.map((c) => ({
              studentId: c.studentId,
              academicYearId: c.academicYearId,
              feeId: c.fees[fee.id].id,
            })),
          ],
          value,
          fromMonth: form.from,
          toMonth: toMonth ?? null,
          reason: form.reason,
        }),
      { onSuccess: onDone },
    );
  }

  return (
    <FeeFormDialog
      testId="individual-discount"
      title={t('individual.title')}
      description={t('individual.help')}
      confirmLabel={t('individual.confirm')}
      pending={pending}
      // Without a value the click says what is missing.
      blocked={!!value && !ready}
      dirty={dirty}
      failure={failure}
      knownFields={['reason']}
      onClose={onClose}
      onSubmit={submit}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldSelect
          id="discount-fee"
          label={t('individual.fee')}
          value={form.feeId}
          onValueChange={(feeId) => set({ feeId })}
          options={fees.map((f) => ({ value: f.id, label: feeName(f, locale) }))}
          data-testid="discount-fee"
        />
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-[1fr_5.5rem] items-end gap-2">
            <FieldText
              id="discount-value"
              label={t('individual.value')}
              required
              dir="ltr"
              inputMode="decimal"
              autoComplete="off"
              value={typed.text}
              onValueChange={(text) => {
                setDirty(true);
                setTyped((x) => ({ ...x, text }));
              }}
              aria-invalid={(touched && !value) || undefined}
              aria-describedby={touched && !value ? 'discount-value-wrong' : undefined}
              data-testid="discount-value"
            />
            <FieldSelect
              id="discount-unit"
              label={t('unit')}
              value={typed.unit}
              onValueChange={(unit) =>
                setTyped((x) => ({ ...x, unit: unit as TypedDiscount['unit'] }))
              }
              options={[
                { value: 'RATE', label: '%' },
                { value: 'AMOUNT', label: t('dinars') },
              ]}
              data-testid="discount-unit"
            />
          </div>
          {touched && !value && (
            <FieldError
              id="discount-value-wrong"
              role={undefined}
              data-testid="discount-value-wrong"
            >
              {typed.unit === 'RATE' ? t('rateError') : t('amountError')}
            </FieldError>
          )}
        </div>
        <MonthSelect
          id="discount-from"
          label={t('fromMonth')}
          value={form.from}
          months={options}
          onChange={(from) => set({ from })}
        />
        <MonthSelect
          id="discount-to"
          label={t('toMonth')}
          value={to}
          months={between(options, form.from)}
          onChange={(value_) => set({ to: value_ })}
        />
      </div>
      {offered.map((c) => (
        <Label key={c.studentId} className="relative leading-snug font-normal max-md:min-h-11">
          <Checkbox
            name="discount-sibling"
            checked={also.has(c.studentId)}
            onCheckedChange={() => {
              setDirty(true);
              setAlso((x) => {
                const next = new Set(x);
                if (!next.delete(c.studentId)) next.add(c.studentId);
                return next;
              });
            }}
            data-testid="discount-sibling"
          />
          {t('individual.also', { name: c.name })}
        </Label>
      ))}
      <ReasonField
        id="discount-reason"
        value={form.reason}
        onChange={(reason) => set({ reason })}
        missing={missingReason}
        error={failure?.fieldErrors?.reason}
      />
      <StudentEffectBox state={effect}>
        {(e) => <PeriodAndTotal effect={e} label={fee ? labelFor(fee.rhythm) : ''} />}
      </StudentEffectBox>
      {value &&
        fee &&
        chosen.map((c) => (
          <ChildEffect
            key={c.studentId}
            child={c}
            request={request(c.fees[fee.id].id)}
            label={labelFor(c.fees[fee.id].rhythm)}
            onOk={onOk}
          />
        ))}
    </FeeFormDialog>
  );
}

/** "Arrêter la remise": the first month without it. Used by the student page and "À vérifier". */
export function EndDiscountDialog({
  feeRef,
  discount,
  name,
  period,
  months,
  pending,
  failure,
  onSubmit,
  onClose,
}: {
  feeRef: StudentFeeRef;
  discount: Pick<StudentDiscount, 'id' | 'version' | 'fromMonth' | 'toMonth'>;
  /** The discount, or the student in "À vérifier". */
  name: string;
  /** Name and rhythm of the fee it lowers, when known. */
  period?: { fee: string; rhythm: FeeRhythm } | null;
  months: string[];
  pending: boolean;
  failure: { code?: string; fieldErrors?: Record<string, string> } | null;
  /** First month without the discount. */
  onSubmit: (fromMonth: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations('fees');
  const options = between(months, discount.fromMonth, discount.toMonth);
  const [from, setFrom] = useState(() =>
    pickMonth(options, addMonths(todayInTunis().slice(0, 7), 1)),
  );
  const [dirty, setDirty] = useState(false);
  const effect = useStudentEffect(
    feeRef,
    {
      action: 'END_DISCOUNT',
      studentDiscountId: discount.id,
      toMonth: addMonths(from, -1),
    },
    discount.version,
  );
  return (
    <FeeFormDialog
      testId="end-discount"
      title={t('endDiscount.title', { name })}
      confirmLabel={t('endDiscount.confirm')}
      destructive
      pending={pending}
      blocked={!effect.ok}
      dirty={dirty}
      failure={failure}
      onClose={onClose}
      onSubmit={() => onSubmit(from)}
    >
      <MonthSelect
        id="end-discount-from"
        label={t('endDiscount.from')}
        value={from}
        months={options}
        onChange={(m) => {
          setDirty(true);
          setFrom(m);
        }}
      />
      <StudentEffectBox state={effect}>
        {(e) => (
          <PeriodAndTotal
            effect={e}
            label={
              period
                ? t(`effect.period.${period.rhythm}`, { fee: period.fee })
                : t('effect.onePeriod')
            }
          />
        )}
      </StudentEffectBox>
    </FeeFormDialog>
  );
}
