'use client';

import { ResultToast } from '@/components/ResultToast';
import { useLocale, useTranslations } from 'next-intl';
import { type ComponentProps, type ReactNode, useEffect, useState } from 'react';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { FieldErrorText } from '@/components/FieldText';
import { FieldSelect } from '@/components/FieldSelect';
import { Notice } from '@/components/Notice';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { FieldDescription, FieldError, FieldLegend, FieldSet } from '@/components/ui/field';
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

/** A group of checkboxes shown as chips. */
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
    <FieldSet className="min-w-0 gap-2" data-testid={testId}>
      <FieldLegend variant="label">{legend}</FieldLegend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className={chipClass}>
            <Checkbox
              name={testId}
              checked={selected.has(o.value)}
              disabled={disabled}
              onCheckedChange={() => onToggle(o.value)}
              aria-invalid={error ? true : undefined}
              data-testid={`${testId}-${o.value}`}
            />
            {o.label}
          </label>
        ))}
      </div>
      {hint && <FieldDescription>{hint}</FieldDescription>}
      {error && (
        <FieldError role={undefined} data-testid={`${testId}-error`}>
          {error}
        </FieldError>
      )}
    </FieldSet>
  );
}

/**
 * Label around a `Checkbox` or a `RadioGroupItem`. Give the control a `name`: without one, its hidden
 * input sits at the top of the dialog, and a click on the label scrolls there.
 */
export const chipClass =
  'relative inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-data-checked:border-primary has-data-checked:bg-accent has-data-disabled:cursor-not-allowed has-data-disabled:opacity-50 max-md:min-h-11';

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

/** Titled card of a dialog. */
export function DialogCard({
  title,
  children,
  ...card
}: Omit<ComponentProps<typeof Card>, 'title'> & { title: string }) {
  return (
    <Card size="sm" {...card}>
      <CardHeader>
        <CardTitle>
          <h3>{title}</h3>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">{children}</CardContent>
    </Card>
  );
}

export function EffectBox({ state }: { state: EffectState }) {
  const t = useTranslations('feePlan');
  const locale = useLocale();
  if (state.status === 'idle') return null;
  const { effect } = state;
  return (
    <DialogCard
      title={t('effect.title')}
      aria-live="polite"
      data-testid="change-effect"
      data-status={state.status}
    >
      {state.status === 'loading' && <p>{t('effect.loading')}</p>}
      {state.status === 'failed' && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-destructive">
            {t('effect.failed')}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={state.retry}>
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
            <span className="font-medium">{formatDifference(effect.difference, locale)}</span>
          </Row>
          <Row label={t('effect.earlier')}>{t('effect.unchanged')}</Row>
          {effect.correctedKept > 0 && (
            <Row label={t('effect.corrected')} testId="effect-corrected">
              {effect.correctedKept}
            </Row>
          )}
          {effect.paidKept > 0 && (
            <Row label={t('effect.paid')} testId="effect-paid-kept">
              <strong className="font-medium">{effect.paidKept}</strong>
            </Row>
          )}
        </dl>
      )}
    </DialogCard>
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
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums" data-testid={testId}>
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
    <Notice
      tone="warning"
      role="alert"
      testId="leave-guard"
      action={
        <span className="flex gap-2">
          <Button type="button" variant="outline" size="sm" autoFocus onClick={guard.stay}>
            {t('leave.stay')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={guard.leave}
            data-testid="leave-confirm"
          >
            {t('leave.leave')}
          </Button>
        </span>
      }
    >
      {t('leave.ask')}
    </Notice>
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
    return <ResultToast tone="warning" text={noAnswer} trigger={failure} testId="fee-plan-error" />;
  }
  const other = Object.entries(failure.fieldErrors ?? {}).find(([field]) => !known.includes(field));
  return (
    <>
      <ActionErrorMessage code={failure.code} trigger={failure} testId="fee-plan-error" />
      {!failure.code && other && (
        <Notice tone="destructive" role="alert">
          <FieldErrorText code={other[1]} testId="fee-plan-field-error" />
        </Notice>
      )}
    </>
  );
}
