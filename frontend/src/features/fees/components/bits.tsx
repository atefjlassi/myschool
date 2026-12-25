'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { FieldErrorText } from '@/components/FieldText';
import { FieldSelect } from '@/components/FieldSelect';
import { Button } from '@/components/ui/button';
import { formatAmount, formatDifference } from '@/lib/money';
import type { ChangePreview, previewChange } from '../actions';
import { monthName } from '../plan';
import type { ChangeEffect, Fee, PlanRef } from '../types';

export const feeName = (fee: Pick<Fee, 'nameFr' | 'nameAr'>, locale: string) =>
  locale === 'ar' && fee.nameAr ? fee.nameAr : fee.nameFr;

/** Digits of an amount, left to right in both languages; the unit is in the heading. */
export function Amount({ value }: { value: string }) {
  return (
    <bdi dir="ltr" className="whitespace-nowrap tabular-nums">
      {formatAmount(value)}
    </bdi>
  );
}

export function MonthSelect({
  id,
  label,
  value,
  months,
  onChange,
  error,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  months: readonly string[];
  onChange: (month: string) => void;
  error?: string;
  hint?: string;
}) {
  const locale = useLocale();
  return (
    <FieldSelect
      id={id}
      label={label}
      value={value}
      onValueChange={onChange}
      options={months.map((m) => ({ value: m, label: monthName(m, locale) }))}
      error={error}
      hint={hint}
      data-testid={id}
    />
  );
}

/** A group of checkboxes shown as chips, 44 px high. */
export function ChipGroup({
  legend,
  options,
  selected,
  onToggle,
  disabled = false,
  error,
  hint,
  testId,
}: {
  legend: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  selected: ReadonlySet<string>;
  onToggle: (value: string) => void;
  disabled?: boolean;
  /** Translated. */
  error?: string;
  hint?: string;
  testId: string;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col" data-testid={testId}>
      <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-400">
        {legend}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className={chipClass}>
            <input
              type="checkbox"
              checked={selected.has(o.value)}
              disabled={disabled}
              onChange={() => onToggle(o.value)}
              aria-invalid={error ? true : undefined}
              data-testid={`${testId}-${o.value}`}
              className="size-4 rounded border-gray-300 text-brand-500 disabled:opacity-50"
            />
            {o.label}
          </label>
        ))}
      </div>
      {hint && <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{hint}</p>}
      {error && (
        <p
          className="mt-1.5 text-sm text-red-600 dark:text-red-400"
          data-testid={`${testId}-error`}
        >
          {error}
        </p>
      )}
    </fieldset>
  );
}

export const chipClass =
  'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-gray-300 px-3 text-sm text-gray-700 has-checked:border-brand-300 has-checked:bg-brand-50 has-disabled:cursor-not-allowed has-disabled:opacity-60 dark:border-gray-700 dark:text-gray-300 dark:has-checked:bg-brand-500/12';

// ------------------------------------------------------------------ effect of a change (AC-10)

export type EffectState = {
  status: 'idle' | 'loading' | 'ready' | 'failed';
  effect: ChangeEffect | null;
  failure: { code?: string; fieldErrors?: Record<string, string> } | null;
  retry: () => void;
};

/**
 * Asks the effect of the change being typed, once the user stops typing; an answer that comes late
 * is dropped. `change` = `null`: nothing to measure (nothing changed, or an invalid field).
 */
export function useEffectPreview(
  ref: PlanRef,
  change: ChangePreview | null,
  preview: typeof previewChange,
  /** Of the plan: somebody else changed it, so the effect is asked again. */
  version: number,
): EffectState {
  const [attempt, setAttempt] = useState(0);
  const key = change && `${attempt}/${version}/${JSON.stringify(change)}`;
  const [answer, setAnswer] = useState<{
    key: string;
    result: Awaited<ReturnType<typeof previewChange>>;
  } | null>(null);
  useEffect(() => {
    if (!key || !change) return;
    let live = true;
    const timer = setTimeout(async () => {
      let result: Awaited<ReturnType<typeof previewChange>>;
      try {
        result = await preview(ref, change);
      } catch {
        result = { ok: false, code: 'server.error' };
      }
      if (live) setAnswer({ key, result });
    }, 500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // `key` stands for `change` and the attempt; `ref` and the action never change in a dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const retry = () => setAttempt((n) => n + 1);
  if (!key) return { status: 'idle', effect: null, failure: null, retry };
  if (answer?.key !== key) return { status: 'loading', effect: null, failure: null, retry };
  return answer.result.ok
    ? { status: 'ready', effect: answer.result.effect, failure: null, retry }
    : { status: 'failed', effect: null, failure: answer.result, retry };
}

export function EffectBox({ state }: { state: EffectState }) {
  const t = useTranslations('feePlan');
  const locale = useLocale();
  if (state.status === 'idle') return null;
  const { effect } = state;
  return (
    <section
      aria-live="polite"
      data-testid="change-effect"
      data-status={state.status}
      className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm dark:border-gray-800 dark:bg-white/3"
    >
      <h3 className="font-semibold text-gray-800 dark:text-white/90">{t('effect.title')}</h3>
      {state.status === 'loading' && <p>{t('effect.loading')}</p>}
      {state.status === 'failed' && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-red-600 dark:text-red-400">
            {t('effect.failed')}
          </p>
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
      )}
      {effect && (
        <dl className="flex flex-col gap-1.5">
          <Row label={t('effect.students')} testId="effect-students">
            {effect.students}
          </Row>
          <Row label={t('effect.difference')} testId="effect-difference">
            <span className="font-semibold">{formatDifference(effect.difference, locale)}</span>
          </Row>
          <Row label={t('effect.earlier')}>{t('effect.unchanged')}</Row>
          {effect.correctedKept > 0 && (
            <Row label={t('effect.corrected')} testId="effect-corrected">
              {effect.correctedKept}
            </Row>
          )}
          {effect.paidKept > 0 && (
            <Row label={t('effect.paid')} testId="effect-paid-kept">
              <strong className="font-semibold">{effect.paidKept}</strong>
            </Row>
          )}
        </dl>
      )}
    </section>
  );
}

export function Row({
  label,
  children,
  testId,
}: {
  label: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4">
      <dt className="text-gray-600 dark:text-gray-400">{label}</dt>
      <dd className="text-gray-800 tabular-nums dark:text-white/90" data-testid={testId}>
        {children}
      </dd>
    </div>
  );
}

// ------------------------------------------------------------------ dialogs

/** Closing with something typed asks first (design v2, 12). */
export function useLeaveGuard(dirty: boolean, onClose: () => void) {
  const [asking, setAsking] = useState(false);
  /** Where the user was: "Continuer" goes back there, not to the top of the dialog. */
  const [origin, setOrigin] = useState<Element | null>(null);
  return {
    asking: asking && dirty,
    stay: () => {
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus();
      setAsking(false);
    },
    leave: onClose,
    close: () => {
      if (!dirty) return onClose();
      setOrigin(document.activeElement);
      setAsking(true);
    },
  };
}

export function LeaveBar({ guard }: { guard: ReturnType<typeof useLeaveGuard> }) {
  const t = useTranslations('feePlan');
  if (!guard.asking) return null;
  return (
    <div
      role="alert"
      data-testid="leave-guard"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
    >
      <span>{t('leave.ask')}</span>
      <span className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-md:h-11"
          autoFocus
          onClick={guard.stay}
        >
          {t('leave.stay')}
        </Button>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          className="max-md:h-11"
          onClick={guard.leave}
          data-testid="leave-confirm"
        >
          {t('leave.leave')}
        </Button>
      </span>
    </div>
  );
}

/** Failure of a save: its message, or the first field message the form has no input for. */
export function Failure({
  failure,
  known = [],
  noAnswer,
}: {
  failure: { code?: string; fieldErrors?: Record<string, string> } | null;
  /** Fields that show their own message. */
  known?: readonly string[];
  /** Instead of the usual words when nobody knows whether it was done (money, F-105). */
  noAnswer?: string;
}) {
  if (!failure) return null;
  if (noAnswer && failure.code === 'server.error') {
    return (
      <p
        role="alert"
        data-testid="fee-plan-error"
        className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
      >
        {noAnswer}
      </p>
    );
  }
  const other = Object.entries(failure.fieldErrors ?? {}).find(([field]) => !known.includes(field));
  return (
    <>
      <ActionErrorMessage code={failure.code} testId="fee-plan-error" />
      {!failure.code && other && (
        <div role="alert">
          <FieldErrorText code={other[1]} testId="fee-plan-field-error" />
        </div>
      )}
    </>
  );
}
