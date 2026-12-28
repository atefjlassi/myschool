'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { SectionCard } from '@/components/SectionCard';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { DoneStatus } from '@/features/students/components/bits';
import { ConfirmDialog } from '@/features/students/components/ConfirmDialog';
import { todayInTunis } from '@/lib/dates';
import { monthName, rulesAt } from '../plan';
import { addMonths, pickMonth } from '../student';
import type { markStaff, unmarkStaff } from '../student-actions';
import type { FamilyFeesData } from '../student-data';
import { DialogCard, feeName, MonthSelect, Row } from './bits';
import { FeeFormDialog } from './effect';
import { Note } from './FeePlanView';
import { DiscountValueText } from './StudentFeesView';

export type FamilyFeeActions = { mark: typeof markStaff; unmark: typeof unmarkStaff };

/** Staff mark of a family: its children get the staff discount of the plan. */
export function StaffCard({
  tenantId,
  familyId,
  data,
  actions,
}: {
  tenantId: string;
  familyId: string;
  data: FamilyFeesData;
  actions: FamilyFeeActions;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const hydrated = useHydrated();
  const [opened, setOpened] = useState<'mark' | 'unmark' | null>(null);
  const [saved, setSaved] = useState(false);
  const action = useSetupAction();
  const mark = data.fees.staffMark;
  const open = (next: 'mark' | 'unmark') => {
    action.setFailure(null);
    setSaved(false);
    setOpened(next);
  };
  const done = () => {
    setOpened(null);
    setSaved(true);
  };
  return (
    <SectionCard
      title={t('staff.title')}
      testId="staff-mark"
      actions={
        data.canManage && (
          <Button
            variant="outline"
            disabled={!hydrated}
            aria-label={mark ? t('staff.unmarkNamed') : undefined}
            onClick={() => open(mark ? 'unmark' : 'mark')}
            data-testid={mark ? 'staff-unmark' : 'staff-mark-open'}
          >
            {mark ? t('staff.unmark') : t('staff.mark')}
          </Button>
        )
      }
    >
      <DoneStatus message={saved ? t('saved') : null} />
      <p className="text-sm text-muted-foreground" data-testid="staff-mark-text">
        {mark
          ? t('staff.yes', { month: monthName(mark.fromMonth, locale) })
          : data.canManage
            ? t('staff.no')
            : t('staff.noRead')}
      </p>
      {opened === 'mark' && (
        <MarkDialog
          tenantId={tenantId}
          familyId={familyId}
          data={data}
          action={actions.mark}
          onClose={() => setOpened(null)}
          onDone={done}
        />
      )}
      {mark && (
        <ConfirmDialog
          open={opened === 'unmark'}
          title={t('staff.unmarkTitle')}
          description={t('staff.unmarkBody')}
          confirmLabel={t('staff.unmarkConfirm')}
          pending={action.pending}
          errorCode={action.failure?.code}
          onCancel={() => setOpened(null)}
          onConfirm={() =>
            action.run(() => actions.unmark({ tenantId, familyId, version: mark.version }), {
              onSuccess: done,
            })
          }
          testId="staff-unmark-dialog"
        />
      )}
    </SectionCard>
  );
}

/** The API has no preview of a mark: the dialog shows the discount of the plan, not the DT. */
function MarkDialog({
  tenantId,
  familyId,
  data,
  action,
  onClose,
  onDone,
}: {
  tenantId: string;
  familyId: string;
  data: FamilyFeesData;
  action: typeof markStaff;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const now = todayInTunis().slice(0, 7);
  const months = data.months.length > 0 ? data.months : [now, addMonths(now, 1)];
  const [from, setFrom] = useState(() => pickMonth(months, addMonths(now, 1)));
  const [dirty, setDirty] = useState(false);
  const { pending, failure, run } = useSetupAction();
  const rules = data.plans.flatMap(({ establishment, plan }) => {
    const { staff, staffFeeIds } = rulesAt(plan, from);
    const names = plan.fees
      .filter((f) => staffFeeIds.includes(f.id))
      .map((f) => feeName(f, locale));
    return staff && names.length > 0 ? [{ establishment, staff, names }] : [];
  });
  return (
    <FeeFormDialog
      testId="staff-dialog"
      title={t('staff.title')}
      description={t('staff.markBody')}
      confirmLabel={t('staff.mark')}
      pending={pending}
      dirty={dirty}
      failure={failure}
      knownFields={['fromMonth']}
      onClose={onClose}
      onSubmit={() =>
        run(() => action({ tenantId, familyId, fromMonth: from }), { onSuccess: onDone })
      }
    >
      <MonthSelect
        id="staff-from"
        label={t('staff.from')}
        value={from}
        months={months}
        onChange={(m) => {
          setDirty(true);
          setFrom(m);
        }}
        error={failure?.fieldErrors?.fromMonth}
      />
      {rules.length === 0 ? (
        <Note testId="staff-no-rule">{t('staff.noRule')}</Note>
      ) : (
        <DialogCard title={t('staff.rule')} data-testid="staff-rules">
          <dl className="flex flex-col gap-1.5">
            {rules.map((r) => (
              <Row key={r.establishment} label={`${r.establishment} · ${r.names.join(', ')}`}>
                <DiscountValueText rate={r.staff.rate} amount={r.staff.amount} />
              </Row>
            ))}
          </dl>
          <p className="text-muted-foreground">{t('staff.better')}</p>
        </DialogCard>
      )}
    </FeeFormDialog>
  );
}
