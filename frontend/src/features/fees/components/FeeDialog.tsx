'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { FieldSelect } from '@/components/FieldSelect';
import { FieldText } from '@/components/FieldText';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { label } from '@/features/setup/catalog-label';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { ConfirmDialog } from '@/features/students/components/ConfirmDialog';
import { todayInTunis } from '@/lib/dates';
import { editableAmount, formatAmount, parseAmount } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { ChangePreview } from '../actions';
import { changeMonths, monthName, plannedPrice, startedPrice } from '../plan';
import { priceAt } from '../student';
import {
  type Fee,
  type FeeInput,
  type FeeKind,
  type FeePlan,
  type FeeRhythm,
  type PlanLevel,
  type PlanRef,
  type PlanService,
  RHYTHMS,
  type Term,
} from '../types';
import {
  ChipGroup,
  chipClass,
  EffectBox,
  Failure,
  feeName,
  LeaveBar,
  MonthSelect,
  useEffectPreview,
  useLeaveGuard,
} from './bits';
import { type FeePlanActions, Note } from './FeePlanView';

type Form = {
  /** `SERVICE:<id>` for a service. */
  type: string;
  nameFr: string;
  nameAr: string;
  rhythm: FeeRhythm;
  months: string[];
  terms: string[];
  /** Due dates typed, by period key (`T1`, `ONCE`). */
  due: Record<string, string>;
  /** As typed, by level; a level nobody touched is not here. */
  prices: Record<string, string>;
};

const termKey = (term: Term) => `T${term.ordinal}`;

function initialForm(fee: Fee | null, months: string[], terms: Term[]): Form {
  const keys = fee?.periods.map((p) => p.key) ?? [];
  const due = Object.fromEntries(terms.map((term) => [termKey(term), term.startDate]));
  for (const p of fee?.periods ?? []) if (fee?.rhythm !== 'MONTH') due[p.key] = p.dueDate ?? '';
  return {
    type: fee ? (fee.kind === 'SERVICE' ? `SERVICE:${fee.schoolServiceId}` : fee.kind) : 'OTHER',
    nameFr: fee?.nameFr ?? '',
    nameAr: fee?.nameAr ?? '',
    rhythm: fee?.rhythm ?? 'ONCE',
    months: fee?.rhythm === 'MONTH' ? keys : months,
    terms: fee?.rhythm === 'TERM' ? keys : terms.map(termKey),
    due,
    prices: {},
  };
}

/**
 * Add or change one fee (AC-1..AC-3); in an active plan from a month, with its effect (AC-10). Also
 * stops it (AC-11) or deletes it while nobody was charged with it.
 */
export function FeeDialog({
  planRef,
  plan,
  fee,
  levels,
  months,
  terms,
  services,
  actions,
  onClose,
  onDone,
}: {
  planRef: PlanRef;
  plan: FeePlan;
  /** `null`: a new fee. */
  fee: Fee | null;
  levels: PlanLevel[];
  months: string[];
  terms: Term[];
  services: PlanService[];
  actions: FeePlanActions;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('feePlan');
  const locale = useLocale();
  const active = plan.status === 'ACTIVE';
  /** What a fee is and when it is due no longer change in an active plan. */
  const locked = active && !!fee;
  const [initial] = useState(() => initialForm(fee, months, terms));
  const [form, setForm] = useState(initial);
  const [same, setSame] = useState('');
  const [touched, setTouched] = useState(false);
  const [mode, setMode] = useState<'edit' | 'stop' | 'delete'>('edit');
  const change = changeMonths(months, plan.billingStartMonth, todayInTunis());
  const [from, setFrom] = useState(change.proposed);
  const { pending, failure, run, setFailure } = useSetupAction();
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const toggle = (key: 'months' | 'terms') => (value: string) =>
    set({
      [key]: form[key].includes(value)
        ? form[key].filter((v) => v !== value)
        : [...form[key], value],
    });

  // ---- checks, each next to its field
  const isService = form.type.startsWith('SERVICE:');
  const service = services.find((s) => `SERVICE:${s.id}` === form.type);
  // A level nobody touched keeps its prices, the planned ones too: the API gets the one that runs.
  const at = active ? from : months.at(-1)!;
  const running = (id: string) => (fee ? startedPrice(fee, id, at) : null);
  const shown = (id: string) => {
    const price = running(id);
    return form.prices[id] ?? (price ? editableAmount(price) : '');
  };
  const priceTouched = (id: string) => {
    const price = running(id);
    return shown(id) !== (price ? editableAmount(price) : '');
  };
  const parsed = Object.fromEntries(
    levels.map((l) => {
      if (!priceTouched(l.id)) return [l.id, fee ? priceAt(fee, l.id, at) : null];
      const text = shown(l.id).trim();
      return [l.id, text === '' ? null : (parseAmount(text) ?? undefined)];
    }),
  ) as Record<string, string | null | undefined>;
  const priceError = (id: string) => {
    if (parsed[id] === undefined) return t('fee.amountError');
    // Removing one price would silently stop it for this level only (AC-11).
    if (locked && parsed[id] === null && priceAt(fee, id, at) !== null) return t('fee.keepPrice');
    return null;
  };
  const wrongPrices = levels.filter((l) => priceError(l.id));
  const sameWrong = same.trim() !== '' && parseAmount(same) === null;
  const nameMissing = !isService && !form.nameFr.trim();
  const keys =
    form.rhythm === 'MONTH'
      ? months.filter((m) => form.months.includes(m))
      : form.rhythm === 'TERM'
        ? terms.map(termKey).filter((k) => form.terms.includes(k))
        : ['ONCE'];
  const valid = wrongPrices.length === 0 && !nameMissing && keys.length > 0;

  const input: FeeInput = {
    kind: (isService ? 'SERVICE' : form.type) as FeeKind,
    ...(isService ? { schoolServiceId: form.type.slice('SERVICE:'.length) } : {}),
    nameFr: isService ? (service?.nameFr ?? form.nameFr) : form.nameFr,
    nameAr: (isService ? (service?.nameAr ?? form.nameAr) : form.nameAr) || null,
    rhythm: form.rhythm,
    periods: keys.map((key) => ({
      key,
      ...(form.rhythm === 'MONTH' ? {} : { dueDate: form.due[key] || null }),
    })),
    prices: levels.flatMap((l) => {
      const amount = parsed[l.id];
      return amount ? [{ offeredLevelId: l.id, amount }] : [];
    }),
  };
  const pricesChanged = levels.some((l) => priceTouched(l.id));
  const dirty =
    pricesChanged ||
    JSON.stringify({ ...form, prices: {} }) !== JSON.stringify({ ...initial, prices: {} });
  /** A new name alone changes no amount. */
  const measured = active && (fee ? pricesChanged : dirty);
  const preview: ChangePreview | null =
    mode === 'stop'
      ? { fromMonth: from, stopFeeId: fee!.id }
      : measured && valid
        ? { fromMonth: from, feeId: fee?.id ?? null, fee: input }
        : null;
  const effect = useEffectPreview(planRef, preview, actions.preview, plan.version);
  const guard = useLeaveGuard(dirty && mode === 'edit', onClose);
  const title = fee ? feeName(fee, locale) : '';

  function submit(e: FormEvent) {
    e.preventDefault();
    if (mode === 'stop') {
      run(
        () => actions.stopFee(planRef, { feeId: fee!.id, version: plan.version, fromMonth: from }),
        { onSuccess: onDone },
      );
      return;
    }
    setTouched(true);
    if (!valid) {
      const first = nameMissing
        ? 'fee-nameFr'
        : wrongPrices[0]
          ? `fee-price-${wrongPrices[0].id}`
          : null;
      if (first) document.getElementById(first)?.focus();
      return;
    }
    run(
      () =>
        actions.saveFee(planRef, {
          version: plan.version,
          feeId: fee?.id ?? null,
          fee: input,
          fromMonth: measured ? from : null,
        }),
      { onSuccess: onDone },
    );
  }

  if (mode === 'delete' && fee) {
    return (
      <ConfirmDialog
        open
        title={t('fee.deleteTitle', { name: title })}
        description={t('fee.deleteHelp')}
        confirmLabel={t('fee.delete')}
        destructive
        pending={pending}
        errorCode={failure?.code}
        onCancel={() => {
          setFailure(null);
          setMode('edit');
        }}
        onConfirm={() =>
          run(() => actions.deleteFee(planRef, { feeId: fee.id, version: plan.version }), {
            onSuccess: onDone,
          })
        }
        testId="fee-delete-dialog"
      />
    );
  }

  const freeServices = services.filter((s) => !plan.fees.some((f) => f.schoolServiceId === s.id));
  return (
    <Dialog open onOpenChange={(open) => !open && guard.close()}>
      <DialogContent
        closeLabel={t('actions.cancel')}
        className={cn('max-h-[90dvh] overflow-y-auto sm:max-w-2xl', SHEET_CONTENT)}
        data-testid="fee-dialog"
      >
        <DialogHeader>
          <DialogTitle>
            {mode === 'stop'
              ? t('fee.stopTitle', { name: title })
              : fee
                ? t('editNamed', { name: title })
                : t('fee.addTitle')}
          </DialogTitle>
          {mode === 'stop' && <DialogDescription>{t('fee.stopHelp')}</DialogDescription>}
        </DialogHeader>
        <form noValidate onSubmit={submit} className="flex flex-col gap-5">
          <Failure failure={failure} known={['fromMonth']} />
          {mode === 'edit' && (
            <>
              {!fee && (
                <FieldSelect
                  id="fee-type"
                  label={t('fee.type')}
                  value={form.type}
                  onValueChange={(type) =>
                    set({
                      type,
                      rhythm: type === 'OTHER' || type === 'REGISTRATION' ? 'ONCE' : 'MONTH',
                    })
                  }
                  options={[
                    ...(['OTHER', 'TUITION', 'REGISTRATION'] as const).map((k) => ({
                      value: k as string,
                      label: t(`fee.types.${k}`),
                    })),
                    ...freeServices.map((s) => ({
                      value: `SERVICE:${s.id}`,
                      label: t('fee.types.SERVICE', { name: feeName(s, locale) }),
                    })),
                  ]}
                  data-testid="fee-type"
                />
              )}
              {!isService && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <FieldText
                    id="fee-nameFr"
                    label={t('fee.nameFr')}
                    value={form.nameFr}
                    onValueChange={(nameFr) => set({ nameFr })}
                    error={touched && nameMissing ? 'validation.required' : undefined}
                    maxLength={100}
                    dir="ltr"
                    lang="fr"
                    required
                    data-testid="fee-nameFr"
                  />
                  <FieldText
                    id="fee-nameAr"
                    label={t('fee.nameAr')}
                    value={form.nameAr}
                    onValueChange={(nameAr) => set({ nameAr })}
                    hint={form.nameAr.trim() ? undefined : t('fee.nameArMissing')}
                    maxLength={100}
                    dir="rtl"
                    lang="ar"
                    optional
                    data-testid="fee-nameAr"
                  />
                </div>
              )}
              {locked && <Note testId="fee-locked">{t('fee.locked')}</Note>}
              <fieldset disabled={locked}>
                <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-400">
                  {t('fee.rhythm')}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {RHYTHMS.map((r) => (
                    <label key={r} className={chipClass}>
                      <input
                        type="radio"
                        name="fee-rhythm"
                        checked={form.rhythm === r}
                        onChange={() => set({ rhythm: r })}
                        data-testid={`fee-rhythm-${r}`}
                      />
                      {t(`rhythm.${r}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
              {form.rhythm === 'MONTH' && (
                <ChipGroup
                  legend={t('fee.months')}
                  options={months.map((m) => ({ value: m, label: monthName(m, locale, false) }))}
                  selected={new Set(form.months)}
                  onToggle={toggle('months')}
                  disabled={locked}
                  error={touched && keys.length === 0 ? t('fee.pickPeriod') : undefined}
                  testId="fee-months"
                />
              )}
              {form.rhythm === 'TERM' && (
                <>
                  <ChipGroup
                    legend={t('fee.terms')}
                    options={terms.map((term) => ({
                      value: termKey(term),
                      label: t('fee.term', { n: term.ordinal }),
                    }))}
                    selected={new Set(form.terms)}
                    onToggle={toggle('terms')}
                    disabled={locked}
                    hint={terms.length === 0 ? t('fee.noTerms') : undefined}
                    error={touched && keys.length === 0 ? t('fee.pickPeriod') : undefined}
                    testId="fee-terms"
                  />
                  {!locked && (
                    <div className="grid gap-4 sm:grid-cols-3">
                      {terms
                        .filter((term) => form.terms.includes(termKey(term)))
                        .map((term) => (
                          <DueDate
                            key={term.id}
                            id={`fee-due-${termKey(term)}`}
                            label={t('fee.termDue', { n: term.ordinal })}
                            value={form.due[termKey(term)] ?? ''}
                            onChange={(v) => set({ due: { ...form.due, [termKey(term)]: v } })}
                          />
                        ))}
                    </div>
                  )}
                </>
              )}
              {form.rhythm === 'ONCE' && !locked && (
                <DueDate
                  id="fee-due-ONCE"
                  label={t('fee.onceDue')}
                  hint={t('fee.onceDueHelp')}
                  value={form.due.ONCE ?? ''}
                  onChange={(v) => set({ due: { ...form.due, ONCE: v } })}
                />
              )}

              <fieldset className="flex flex-col gap-3">
                <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-400">
                  {t('fee.prices')}
                </legend>
                <p className="text-xs text-gray-600 dark:text-gray-400">{t('fee.pricesHelp')}</p>
                {levels.length > 1 && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="fee-same">{t('fee.same')}</Label>
                    <div className="flex gap-2">
                      <Input
                        id="fee-same"
                        dir="ltr"
                        inputMode="decimal"
                        className="max-w-44"
                        value={same}
                        onChange={(e) => setSame(e.target.value)}
                        aria-invalid={sameWrong || undefined}
                        aria-describedby={sameWrong ? 'fee-same-error' : undefined}
                        data-testid="fee-same"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11"
                        disabled={parseAmount(same) === null}
                        onClick={() =>
                          set({
                            prices: Object.fromEntries(levels.map((l) => [l.id, same.trim()])),
                          })
                        }
                        data-testid="fee-copy-all"
                      >
                        {t('fee.copyAll')}
                      </Button>
                    </div>
                    {sameWrong && (
                      <p id="fee-same-error" className="text-sm text-red-700 dark:text-red-400">
                        {t('fee.amountError')}
                      </p>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                  {levels.map((l) => {
                    const id = `fee-price-${l.id}`;
                    const error = touched ? priceError(l.id) : null;
                    const planned = locked ? plannedPrice(fee, l.id, from) : null;
                    return (
                      <div key={l.id} className="flex min-w-0 flex-col justify-end gap-1.5">
                        <Label htmlFor={id}>{label(l, locale)}</Label>
                        <Input
                          id={id}
                          dir="ltr"
                          inputMode="decimal"
                          placeholder="–"
                          value={shown(l.id)}
                          onChange={(e) =>
                            set({ prices: { ...form.prices, [l.id]: e.target.value } })
                          }
                          aria-invalid={error ? true : undefined}
                          aria-describedby={
                            [error && `${id}-error`, planned && `${id}-planned`]
                              .filter(Boolean)
                              .join(' ') || undefined
                          }
                          data-testid="fee-price-input"
                        />
                        {planned && (
                          <p
                            id={`${id}-planned`}
                            className="text-xs text-gray-600 dark:text-gray-400"
                            data-testid="fee-price-planned"
                          >
                            {t(priceTouched(l.id) ? 'fee.plannedReplaced' : 'fee.planned', {
                              month: monthName(planned.fromMonth, locale, false),
                              amount: `\u2066${formatAmount(planned.amount)}\u2069`,
                            })}
                          </p>
                        )}
                        {error && (
                          <p id={`${id}-error`} className="text-sm text-red-700 dark:text-red-400">
                            {error}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            </>
          )}
          {(mode === 'stop' || active) && (
            <MonthSelect
              id="fee-from"
              label={mode === 'stop' ? t('fee.stopFrom') : fee ? t('fee.from') : t('fee.fromNew')}
              value={from}
              months={change.options}
              onChange={setFrom}
              error={failure?.fieldErrors?.fromMonth}
            />
          )}
          <EffectBox state={effect} />
          <LeaveBar guard={guard} />
          <DialogFooter className={SHEET_FOOTER}>
            {mode === 'edit' && fee && !dirty && (fee.deletable || active) && (
              <Button
                type="button"
                variant="ghost"
                className="text-red-700 hover:text-red-800 md:me-auto dark:text-red-400"
                onClick={() => setMode(fee.deletable ? 'delete' : 'stop')}
                data-testid={fee.deletable ? 'fee-delete' : 'fee-stop'}
              >
                {fee.deletable ? t('fee.delete') : t('fee.stop')}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={mode === 'stop' ? () => setMode('edit') : guard.close}
            >
              {mode === 'stop' ? t('actions.back') : t('actions.cancel')}
            </Button>
            <Button
              type="submit"
              variant={mode === 'stop' ? 'destructive' : 'default'}
              // In an active plan, the effect is seen before it is confirmed (AC-10).
              disabled={
                pending || (!!preview && !effect.effect) || (!!fee && !dirty && mode === 'edit')
              }
              data-testid="fee-save"
            >
              {pending
                ? t('actions.saving')
                : mode === 'stop'
                  ? t('fee.stop')
                  : measured
                    ? t('actions.confirm')
                    : t('actions.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DueDate({
  id,
  label: text,
  value,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
}) {
  return (
    <FieldText
      id={id}
      type="date"
      dir="ltr"
      className="text-start sm:max-w-56"
      label={text}
      hint={hint}
      value={value}
      onValueChange={onChange}
      data-testid={id}
    />
  );
}
