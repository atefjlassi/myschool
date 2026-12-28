'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { FieldText } from '@/components/FieldText';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field';
import { useSetupAction } from '@/features/setup/use-setup-action';
import type { updateDates } from '../actions';
import type { FeePlan, PlanRef } from '../types';
import { Failure, LeaveBar, MonthSelect, useLeaveGuard } from './bits';
import { Note } from './FeePlanView';

/** AC-3, AC-5: first month billed (draft only) and the due day of the months. */
export function DatesDialog({
  planRef,
  plan,
  months,
  action,
  onClose,
  onDone,
}: {
  planRef: PlanRef;
  plan: FeePlan;
  months: string[];
  action: typeof updateDates;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('feePlan');
  const draft = plan.status === 'DRAFT';
  const [start, setStart] = useState(plan.billingStartMonth);
  const [day, setDay] = useState(String(plan.dueDay));
  const [wrong, setWrong] = useState(false);
  const { pending, failure, run } = useSetupAction();
  const dirty = start !== plan.billingStartMonth || day !== String(plan.dueDay);
  const guard = useLeaveGuard(dirty, onClose);

  function submit(e: FormEvent) {
    e.preventDefault();
    const valid = /^\d{1,2}$/.test(day.trim()) && Number(day) >= 1 && Number(day) <= 28;
    setWrong(!valid);
    if (!valid) {
      document.getElementById('dates-day')?.focus();
      return;
    }
    run(
      () =>
        action(planRef, {
          version: plan.version,
          dueDay: Number(day),
          ...(draft ? { billingStartMonth: start } : {}),
        }),
      { onSuccess: onDone },
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && guard.close()}>
      <DialogContent
        closeLabel={t('actions.cancel')}
        className={SHEET_CONTENT}
        data-testid="dates-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t('dates.title')}</DialogTitle>
        </DialogHeader>
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Failure failure={failure} known={['billingStartMonth']} />
          {draft ? (
            <MonthSelect
              id="dates-start"
              label={t('dates.start')}
              value={start}
              months={months}
              onChange={setStart}
              hint={t('dates.startHelp')}
              error={failure?.fieldErrors?.billingStartMonth}
            />
          ) : (
            <Note testId="dates-active">{t('dates.active')}</Note>
          )}
          <div className="flex flex-col gap-2">
            <FieldText
              id="dates-day"
              label={t('dates.day')}
              value={day}
              onValueChange={(v) => {
                setDay(v);
                setWrong(false);
              }}
              dir="ltr"
              inputMode="numeric"
              aria-invalid={wrong || undefined}
              aria-describedby={wrong ? 'dates-day-range' : undefined}
              data-testid="dates-day"
            />
            {wrong && (
              <FieldError id="dates-day-range" role={undefined}>
                {t('dates.dayError')}
              </FieldError>
            )}
          </div>
          <LeaveBar guard={guard} />
          <DialogFooter className={SHEET_FOOTER}>
            <Button type="button" variant="outline" onClick={guard.close}>
              {t('actions.cancel')}
            </Button>
            <Button type="submit" disabled={pending} data-testid="dates-save">
              {pending ? t('actions.saving') : t('actions.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
