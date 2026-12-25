'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useState } from 'react';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { FieldErrorText } from '@/components/FieldText';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useBff } from '@/features/enrollment/use-bff';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { formatDifference, formatMoney } from '@/lib/money';
import { cn } from '@/lib/utils';
import type {
  ActionFailure,
  EffectAnswer,
  StudentFeeEffect,
  StudentFeeEffectRequest,
  StudentFeeRef,
} from '../types';
import { Failure, LeaveBar, Row, useLeaveGuard } from './bits';

export type StudentEffect = {
  /** `none`: no fees there, so nothing to show; `invalid`: the API refused a field. */
  status: 'idle' | 'loading' | 'failed' | 'expired' | 'invalid' | 'none' | 'ready';
  effect: StudentFeeEffect | null;
  invalid?: string;
  retry: () => void;
  /** Calculated and not refused: the money button of a fee dialog waits for it. */
  ok: boolean;
};

/** Asks what an action would do to the fees while its dialog is open; `null` = nothing to ask yet. */
export function useStudentEffect(
  ref: StudentFeeRef | null,
  request: StudentFeeEffectRequest | null,
  /** Of what is changed: somebody else changed it, so the effect is asked again. */
  version = 0,
): StudentEffect {
  const [attempt, setAttempt] = useState(0);
  const body =
    ref && request
      ? {
          establishmentId: ref.establishmentId,
          academicYearId: ref.academicYearId,
          studentId: ref.studentId,
          request,
        }
      : null;
  const answer = useBff<EffectAnswer>('/bff/fee-effects', body, {
    delay: 300,
    reloadKey: `${attempt}/${version}`,
  });
  const retry = () => setAttempt((n) => n + 1);
  if (answer.status !== 'ready') {
    const status = answer.status === 'error' ? 'failed' : answer.status;
    return { status, effect: null, retry, ok: false };
  }
  const { effect, invalid } = answer.data;
  return {
    status: effect ? 'ready' : invalid ? 'invalid' : 'none',
    effect,
    invalid,
    retry,
    ok: !!effect && !effect.blockedBy,
  };
}

/** "Effet sur les frais": the rows of the action, then what is kept whatever the action. */
export function StudentEffectBox({
  state,
  title,
  children,
  testId = 'fee-effect',
}: {
  state: StudentEffect;
  title?: string;
  /** `<dl>` rows. */
  children: (effect: StudentFeeEffect) => ReactNode;
  testId?: string;
}) {
  const t = useTranslations('fees');
  if (state.status === 'idle' || state.status === 'none') return null;
  const { effect } = state;
  return (
    <section
      aria-live="polite"
      data-testid={testId}
      data-status={state.status}
      className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm dark:border-gray-800 dark:bg-white/3"
    >
      <h3 className="font-semibold text-gray-800 dark:text-white/90">
        {title ?? t('effect.title')}
      </h3>
      {state.status === 'loading' && <p>{t('effect.loading')}</p>}
      {state.status === 'expired' && (
        <p role="alert" className="text-red-600 dark:text-red-400">
          {t('service.expired')}
        </p>
      )}
      {state.status === 'invalid' && (
        <FieldErrorText code={state.invalid} testId={`${testId}-invalid`} />
      )}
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
      {effect?.blockedBy && (
        <ActionErrorMessage code={effect.blockedBy} testId={`${testId}-blocked`} />
      )}
      {effect && !effect.blockedBy && (
        <dl className="flex flex-col gap-1.5">
          {children(effect)}
          {effect.correctedKept > 0 && (
            <Row label={t('effect.corrected')} testId={`${testId}-corrected`}>
              {effect.correctedKept}
            </Row>
          )}
          {/* With a choice to make, they are listed next to it (F-105 AC-30). */}
          {!!effect.paidKept && !effect.paidInstallments?.length && (
            <Row label={t('effect.paid')} testId={`${testId}-paid`}>
              <strong className="font-semibold">{effect.paidKept}</strong>
            </Row>
          )}
          {effect.dueKept > 0 && (
            <Row label={t('effect.due')} testId={`${testId}-due`}>
              {effect.dueKept}
            </Row>
          )}
        </dl>
      )}
    </section>
  );
}

/** "280,000 DT → 300,000 DT"; the arrow follows the language. */
export function BeforeAfter({ before, after }: { before?: string | null; after: string }) {
  const t = useTranslations('fees');
  const locale = useLocale();
  if (!before) return <strong className="font-semibold">{formatMoney(after, locale)}</strong>;
  return t.rich('rangeStrong', {
    from: formatMoney(before, locale),
    to: formatMoney(after, locale),
    b: (chunks) => <strong className="font-semibold">{chunks}</strong>,
  });
}

/** Total of the year, before and after, then the difference. */
export function TotalRows({ effect }: { effect: StudentFeeEffect }) {
  const t = useTranslations('fees');
  const locale = useLocale();
  return (
    <>
      <Row label={t('effect.total')} testId="effect-total">
        <BeforeAfter before={effect.totalBefore} after={effect.totalAfter} />
      </Row>
      <Row label={t('effect.difference')} testId="effect-difference">
        {formatDifference(effect.difference, locale)}
      </Row>
    </>
  );
}

/**
 * Shell of the fee dialogs: title, form, failure, "Quitter sans enregistrer ?", buttons. Bottom
 * sheet on a phone.
 */
export function FeeFormDialog({
  testId,
  title,
  description,
  confirmLabel,
  destructive = false,
  pending = false,
  blocked = false,
  dirty,
  failure = null,
  knownFields,
  noAnswer,
  extra,
  dismissLabel,
  onSubmit,
  onClose,
  children,
}: {
  testId: string;
  title: string;
  description?: ReactNode;
  /** `null`: nothing to confirm, the dialog only informs. */
  confirmLabel: string | null;
  destructive?: boolean;
  pending?: boolean;
  /** The effect is not known yet, or the action is refused. */
  blocked?: boolean;
  dirty: boolean;
  failure?: Omit<ActionFailure, 'ok'> | null;
  /** Fields that show their own message. */
  knownFields?: readonly string[];
  /** Words for a lost answer (F-105). */
  noAnswer?: string;
  /** At the start of the footer. */
  extra?: ReactNode;
  /** Instead of "Annuler", where that word means cancelling money (F-105). */
  dismissLabel?: string;
  onSubmit?: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const t = useTranslations('fees');
  const guard = useLeaveGuard(dirty, onClose);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!pending && !blocked && confirmLabel) onSubmit?.();
  }
  return (
    // While the request runs, closing would hide its answer.
    <Dialog open onOpenChange={(open) => !open && !pending && guard.close()}>
      <DialogContent
        closeLabel={t('close')}
        showCloseButton={!pending}
        className={cn('max-h-[90dvh] overflow-y-auto sm:max-w-xl', SHEET_CONTENT)}
        data-testid={testId}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Failure failure={failure} known={knownFields} noAnswer={noAnswer} />
          {children}
          {!pending && <LeaveBar guard={guard} />}
          <DialogFooter className={SHEET_FOOTER}>
            {extra}
            <Button type="button" variant="outline" disabled={pending} onClick={guard.close}>
              {dismissLabel ?? (confirmLabel ? t('cancel') : t('close'))}
            </Button>
            {confirmLabel && (
              <Button
                type="submit"
                variant={destructive ? 'destructive' : 'default'}
                disabled={pending || blocked}
                data-testid={`${testId}-save`}
              >
                {pending ? t('saving') : confirmLabel}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
