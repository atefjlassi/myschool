'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { WarningCallout } from '@/components/WarningCallout';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { todayInTunis } from '@/lib/dates';
import { parseAmount } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { previewChange, saveRules } from '../actions';
import {
  changeMonths,
  monthName,
  parseRate,
  plannedRules,
  rulesAt,
  type TypedDiscount,
  typedDiscount,
} from '../plan';
import type { DiscountRulesInput, DiscountValue, FeePlan, PlanRef } from '../types';
import {
  ChipGroup,
  EffectBox,
  Failure,
  feeName,
  LeaveBar,
  MonthSelect,
  useEffectPreview,
  useLeaveGuard,
} from './bits';

export type DiscountType = 'sibling' | 'staff';
const ROWS = { sibling: ['rank2', 'rank3', 'rank4'], staff: ['staff'] } as const;
type RowKey = (typeof ROWS)[DiscountType][number];
type Form = {
  values: Record<RowKey, TypedDiscount>;
  siblingFees: string[];
  staffFees: string[];
};
/** What the user touched; the rest follows the discounts of the chosen month. */
type Typed = Partial<Record<RowKey, TypedDiscount>> & Partial<Omit<Form, 'values'>>;

/** The discounts that run in a month (`null` in a draft). */
function formAt(plan: FeePlan, month: string | null): Form {
  const { sibling, staff, siblingFeeIds, staffFeeIds } = rulesAt(plan, month);
  const rank = (n: number) => typedDiscount(sibling.find((r) => r.childRank === n));
  const tuition = plan.fees.filter((f) => f.kind === 'TUITION').map((f) => f.id);
  return {
    values: { rank2: rank(2), rank3: rank(3), rank4: rank(4), staff: typedDiscount(staff) },
    // Tuition by default (AC-24), until something is chosen.
    siblingFees: siblingFeeIds.length || sibling.length ? siblingFeeIds : tuition,
    staffFees: staffFeeIds.length || staff ? staffFeeIds : tuition,
  };
}

const typedValues = (typed: Typed, rows: readonly RowKey[]) =>
  Object.fromEntries(rows.flatMap((k) => (typed[k] ? [[k, typed[k]]] : []))) as Partial<
    Form['values']
  >;

/** `undefined` = wrong, `null` = no discount. */
function read({ text, unit }: TypedDiscount): DiscountValue | null | undefined {
  if (!text.trim()) return null;
  if (unit === 'RATE') {
    const rate = parseRate(text);
    return rate === null ? undefined : { rate };
  }
  const amount = parseAmount(text);
  return amount === null ? undefined : { amount };
}

/**
 * AC-24, AC-27, AC-10: one window per discount (IMP-009): a rate or an amount per child rank, or for the
 * children of the staff, and the fees concerned. Both discounts are saved as one set per start month, so the
 * other one is sent back as it is in the chosen month.
 */
export function RulesDialog({
  type,
  planRef,
  plan,
  months,
  action,
  preview,
  onClose,
  onDone,
}: {
  type: DiscountType;
  planRef: PlanRef;
  plan: FeePlan;
  months: string[];
  action: typeof saveRules;
  preview: typeof previewChange;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('feePlan');
  const locale = useLocale();
  const active = plan.status === 'ACTIVE';
  const { options, proposed } = changeMonths(months, plan.billingStartMonth, todayInTunis());
  const [from, setFrom] = useState(proposed);
  const [typed, setTyped] = useState<Typed>({});
  const rows: readonly RowKey[] = ROWS[type];
  const feesKey = type === 'sibling' ? 'siblingFees' : 'staffFees';
  const current = rulesAt(plan, active ? from : null);
  const initial = formAt(plan, active ? from : null);
  const form: Form = {
    values: { ...initial.values, ...typedValues(typed, rows) },
    siblingFees: typed.siblingFees ?? initial.siblingFees,
    staffFees: typed.staffFees ?? initial.staffFees,
  };
  /** Sets planned after this month give way to the new one. */
  const replaced = active ? plannedRules(plan).filter((r) => r.fromMonth > from) : [];
  const [touched, setTouched] = useState(false);
  const { pending, failure, run } = useSetupAction();

  const parsed = Object.fromEntries(rows.map((k) => [k, read(form.values[k])])) as Partial<
    Record<RowKey, DiscountValue | null>
  >;
  const wrong = rows.filter((k) => parsed[k] === undefined);
  const kept: DiscountRulesInput = {
    sibling: current.sibling,
    staff: current.staff,
    siblingFeeIds: current.siblingFeeIds,
    staffFeeIds: current.staffFeeIds,
  };
  const rules: DiscountRulesInput =
    type === 'sibling'
      ? {
          ...kept,
          sibling: ([2, 3, 4] as const).flatMap((childRank) => {
            const value = parsed[`rank${childRank}`];
            return value ? [{ ...value, childRank }] : [];
          }),
          siblingFeeIds: form.siblingFees,
        }
      : { ...kept, staff: parsed.staff ?? null, staffFeeIds: form.staffFees };
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const guard = useLeaveGuard(dirty, onClose);
  const effect = useEffectPreview(
    planRef,
    active && dirty && wrong.length === 0 ? { fromMonth: from, discountRules: rules } : null,
    preview,
    plan.version,
  );
  const setValue = (key: RowKey, patch: Partial<TypedDiscount>) =>
    setTyped((x) => ({ ...x, [key]: { ...form.values[key], ...patch } }));
  const toggleFee = (id: string) =>
    setTyped((x) => ({
      ...x,
      [feesKey]: form[feesKey].includes(id)
        ? form[feesKey].filter((y) => y !== id)
        : [...form[feesKey], id],
    }));
  const fees = plan.fees
    .filter((f) => !f.stoppedFrom)
    .map((f) => ({ value: f.id, label: feeName(f, locale) }));

  function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (wrong.length > 0) {
      document.getElementById(`rule-${wrong[0]}`)?.focus();
      return;
    }
    run(() => action(planRef, { version: plan.version, rules, fromMonth: active ? from : null }), {
      onSuccess: onDone,
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && guard.close()}>
      <DialogContent
        closeLabel={t('actions.cancel')}
        className={cn('max-h-[90dvh] overflow-y-auto sm:max-w-xl', SHEET_CONTENT)}
        data-testid="rules-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t(`${type}.title`)}</DialogTitle>
          <DialogDescription>
            {t(`${type}.help`)} {t('rules.help')}
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Failure failure={failure} known={['fromMonth']} />
          <div className="grid gap-4 sm:grid-cols-2">
            {rows.map((key) => {
              const id = `rule-${key}`;
              const name = key === 'staff' ? t('rules.perChild') : t(`sibling.${key}`);
              const { text, unit } = form.values[key];
              const bad = touched && parsed[key] === undefined;
              return (
                <Field key={key} data-invalid={bad || undefined}>
                  <FieldLabel htmlFor={id}>{name}</FieldLabel>
                  <div className="flex gap-2">
                    <Input
                      id={id}
                      dir="ltr"
                      inputMode="decimal"
                      value={text}
                      onChange={(e) => setValue(key, { text: e.target.value })}
                      aria-invalid={bad || undefined}
                      aria-describedby={bad ? `${id}-error` : undefined}
                      data-testid={id}
                    />
                    <NativeSelect
                      className="w-24 shrink-0"
                      value={unit}
                      onChange={(e) => setValue(key, { unit: e.target.value as 'RATE' | 'AMOUNT' })}
                      aria-label={t('rules.unit', { name })}
                      data-testid={`${id}-unit`}
                    >
                      <NativeSelectOption value="RATE">{t('rules.rate')}</NativeSelectOption>
                      <NativeSelectOption value="AMOUNT">{t('rules.amount')}</NativeSelectOption>
                    </NativeSelect>
                  </div>
                  {bad && (
                    <FieldError id={`${id}-error`} role={undefined}>
                      {unit === 'RATE' ? t('rules.rateError') : t('fee.amountError')}
                    </FieldError>
                  )}
                </Field>
              );
            })}
          </div>
          <ChipGroup
            legend={t('rules.fees')}
            options={fees}
            selected={new Set(form[feesKey])}
            onToggle={toggleFee}
            testId={`rules-${type}-fees`}
          />
          {type === 'sibling' && <p className="text-sm text-muted-foreground">{t('rules.best')}</p>}
          {active && (
            <MonthSelect
              id="rules-from"
              label={t('rules.from')}
              value={from}
              months={options}
              onChange={setFrom}
              error={failure?.fieldErrors?.fromMonth}
            />
          )}
          {dirty && replaced.length > 0 && (
            <WarningCallout testId="rules-replaced">
              {t('rules.replaces', {
                months: replaced.map((r) => monthName(r.fromMonth, locale)).join(', '),
              })}
            </WarningCallout>
          )}
          <EffectBox state={effect} />
          <LeaveBar guard={guard} />
          <DialogFooter className={SHEET_FOOTER}>
            <Button type="button" variant="outline" onClick={guard.close}>
              {t('actions.cancel')}
            </Button>
            <Button
              type="submit"
              // In an active plan, the effect is seen before it is confirmed (AC-10).
              disabled={pending || (active && (!dirty || (!wrong.length && !effect.effect)))}
              data-testid="rules-save"
            >
              {pending ? t('actions.saving') : active ? t('actions.confirm') : t('actions.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
