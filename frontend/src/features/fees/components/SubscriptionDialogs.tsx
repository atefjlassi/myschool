'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { Button } from '@/components/ui/button';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { ConfirmDialog } from '@/features/students/components/ConfirmDialog';
import { todayInTunis } from '@/lib/dates';
import { formatDifference, formatMoney } from '@/lib/money';
import { addMonths, between, overlaps, pickMonth } from '../student';
import type { cancelSubscription, endSubscription, subscribe } from '../student-actions';
import type { ServiceRef, StudentFeeRef, Subscription } from '../types';
import { feeName, MonthSelect, Row } from './bits';
import {
  BeforeAfter,
  FeeFormDialog,
  StudentEffectBox,
  TotalRows,
  useStudentEffect,
} from './effect';
import { Note } from './FeePlanView';
import { DECIDE_LATER, paidBlocked, paidInput, PaidMonths } from './PaidMonths';

/** "Ajouter un abonnement" (AC-18, AC-20): service, first and last month, and what it adds. */
export function AddSubscriptionDialog({
  tenantId,
  feeRef,
  services,
  subscriptions,
  months,
  canManage,
  active,
  action,
  onClose,
  onDone,
}: {
  tenantId: string;
  feeRef: StudentFeeRef;
  /** Active services of the establishment. */
  services: ServiceRef[];
  subscriptions: Subscription[];
  months: string[];
  /** OWNER and DIRECTOR may start in a past month. */
  canManage: boolean;
  /** The plan is active: the amounts are known. */
  active: boolean;
  action: typeof subscribe;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const now = todayInTunis().slice(0, 7);
  const starts = canManage ? months : between(months, now);
  const last = months.at(-1)!;
  const [form, setForm] = useState({
    serviceId: '',
    from: pickMonth(starts, addMonths(now, 1)),
    to: last,
  });
  const [dirty, setDirty] = useState(false);
  const { pending, failure, run } = useSetupAction();
  const to = form.to < form.from ? form.from : form.to;
  const free = services.filter(
    (s) =>
      !subscriptions.some(
        (x) =>
          x.schoolServiceId === s.id &&
          overlaps({ from: x.fromMonth, to: x.toMonth }, { from: form.from, to }),
      ),
  );
  const service = free.find((s) => s.id === form.serviceId) ?? free[0];
  // The last month of the year = until the end: the subscription follows the year.
  const toMonth = to === last ? undefined : to;
  const effect = useStudentEffect(
    feeRef,
    active && service
      ? { action: 'SUBSCRIBE', schoolServiceId: service.id, fromMonth: form.from, toMonth }
      : null,
  );
  const set = (patch: Partial<typeof form>) => {
    setDirty(true);
    setForm((f) => ({ ...f, ...patch }));
  };

  return (
    <FeeFormDialog
      testId="add-subscription"
      title={t('sub.title')}
      confirmLabel={service ? t('sub.confirm') : null}
      pending={pending}
      // A draft plan has no amount to wait for.
      blocked={active && !effect.ok}
      dirty={dirty}
      failure={failure}
      onClose={onClose}
      onSubmit={() =>
        service &&
        run(
          () =>
            action({
              tenantId,
              establishmentId: feeRef.establishmentId,
              academicYearId: feeRef.academicYearId,
              schoolServiceId: service.id,
              studentIds: [feeRef.studentId],
              fromMonth: form.from,
              toMonth: toMonth ?? null,
            }),
          { onSuccess: onDone },
        )
      }
    >
      {service ? (
        <FieldSelect
          id="sub-service"
          label={t('sub.service')}
          value={service.id}
          onValueChange={(serviceId) => set({ serviceId })}
          options={free.map((s) => ({ value: s.id, label: feeName(s, locale) }))}
          data-testid="sub-service"
        />
      ) : (
        <Note testId="sub-none">{t('sub.noService')}</Note>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <MonthSelect
          id="sub-from"
          label={t('fromMonth')}
          value={form.from}
          months={starts}
          onChange={(from) => set({ from })}
        />
        <MonthSelect
          id="sub-to"
          label={t('toMonth')}
          value={to}
          months={between(months, form.from)}
          onChange={(value) => set({ to: value })}
        />
      </div>
      {!active && <Note testId="sub-draft">{t('sub.draft')}</Note>}
      {active && (
        <StudentEffectBox state={effect} title={t('sub.added')}>
          {(e) => (
            <>
              {service && e.periodAmountAfter && (
                <Row label={feeName(service, locale)} testId="effect-period">
                  {formatMoney(e.periodAmountAfter, locale)}
                </Row>
              )}
              <TotalRows effect={e} />
            </>
          )}
        </StudentEffectBox>
      )}
    </FeeFormDialog>
  );
}

/** "Arrêter" (AC-21): the last month charged; or remove it when it was typed by mistake. */
export function EndSubscriptionDialog({
  tenantId,
  feeRef,
  subscription,
  serviceName,
  studentName,
  months,
  canManage,
  end,
  cancel,
  onClose,
  onDone,
}: {
  tenantId: string;
  feeRef: StudentFeeRef;
  subscription: Subscription;
  serviceName: string;
  /** On the page of the service, whose subscription it is. */
  studentName?: string;
  months: string[];
  /** OWNER and DIRECTOR may end in a past month. */
  canManage: boolean;
  end: typeof endSubscription;
  cancel: typeof cancelSubscription;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const now = todayInTunis().slice(0, 7);
  const { fromMonth, toMonth } = subscription;
  const earliest = canManage || fromMonth > now ? fromMonth : now;
  const options = between(months, earliest, toMonth);
  const [last, setLast] = useState(() => pickMonth(options, now));
  const [dirty, setDirty] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [paid, setPaid] = useState(DECIDE_LATER);
  const { pending, failure, run, setFailure } = useSetupAction();
  const effect = useStudentEffect(
    feeRef,
    {
      action: 'END_SUBSCRIPTION',
      subscriptionId: subscription.id,
      toMonth: last,
      ...paidInput(paid),
    },
    subscription.version,
  );
  const target = {
    tenantId,
    establishmentId: feeRef.establishmentId,
    subscriptionId: subscription.id,
    version: subscription.version,
  };
  const name = studentName ? `${studentName}, ${serviceName}` : serviceName;

  if (removing) {
    return (
      <ConfirmDialog
        open
        title={t('sub.mistakeTitle', { name })}
        description={t('sub.mistakeBody')}
        confirmLabel={t('sub.mistakeConfirm')}
        destructive
        pending={pending}
        errorCode={failure?.code}
        onCancel={() => {
          setFailure(null);
          setRemoving(false);
        }}
        onConfirm={() => run(() => cancel(target), { onSuccess: onDone })}
        testId="cancel-subscription"
      />
    );
  }
  return (
    <FeeFormDialog
      testId="end-subscription"
      title={t('student.endNamed', { name })}
      confirmLabel={t('student.end')}
      pending={pending}
      blocked={!effect.ok || paidBlocked(paid)}
      dirty={dirty || paid.choice !== 'LATER'}
      failure={failure}
      onClose={onClose}
      onSubmit={() =>
        run(() => end({ ...target, lastMonth: last, ...paidInput(paid) }), { onSuccess: onDone })
      }
      extra={
        <Button
          type="button"
          variant="ghost"
          className="text-red-600 hover:text-red-700 md:me-auto dark:text-red-400"
          onClick={() => {
            setFailure(null);
            setRemoving(true);
          }}
          data-testid="subscription-mistake"
        >
          {t('sub.mistake')}
        </Button>
      }
    >
      <MonthSelect
        id="sub-last"
        label={t('sub.last')}
        value={last}
        months={options}
        onChange={(m) => {
          setDirty(true);
          setLast(m);
        }}
        error={failure?.fieldErrors?.lastMonth}
      />
      <StudentEffectBox state={effect}>
        {(e) => (
          <>
            <Row label={t('sub.removed')} testId="effect-removed">
              {formatDifference(e.difference, locale)}
            </Row>
            <Row label={t('effect.total')} testId="effect-total">
              <BeforeAfter before={e.totalBefore} after={e.totalAfter} />
            </Row>
          </>
        )}
      </StudentEffectBox>
      <PaidMonths state={effect} canDecide={canManage} field={{ value: paid, onChange: setPaid }} />
    </FeeFormDialog>
  );
}
