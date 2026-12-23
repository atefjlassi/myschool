'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { label } from '@/features/setup/catalog-label';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { Card, DoneStatus, PersonName } from '@/features/students/components/bits';
import { ConfirmDialog } from '@/features/students/components/ConfirmDialog';
import { displayName, establishmentName } from '@/features/students/names';
import { Link } from '@/i18n/navigation';
import { todayInTunis } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { monthName, rulesAt } from '../plan';
import { addMonths, pickMonth } from '../student';
import type { markStaff, unmarkStaff } from '../student-actions';
import type { FamilyFeesData } from '../student-data';
import type { FamilyFeeChild } from '../types';
import { Amount, feeName, MonthSelect, Row } from './bits';
import { FeeFormDialog } from './effect';
import { Note } from './FeePlanView';
import { DiscountValueText } from './StudentFeesView';

export type FamilyFeeActions = { mark: typeof markStaff; unmark: typeof unmarkStaff };

/**
 * Fees on the family page (F-104 AC-16, AC-27, AC-42; screen 4): one line per child, the total, and
 * the staff mark. A child of another establishment has a name and a school, never an amount.
 */
export function FamilyFeesCard({
  tenantId,
  familyId,
  data,
  actions,
}: {
  tenantId: string;
  familyId: string;
  /** `null`: failed to load. */
  data: FamilyFeesData | null;
  actions: FamilyFeeActions;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  if (!data) {
    return (
      <Card title={t('family.title')} testId="family-fees">
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {t('loadError')}
        </p>
      </Card>
    );
  }
  const { fees } = data;
  if (fees.children.length === 0) return null;
  return (
    <>
      <Card title={t('family.title')} testId="family-fees">
        <ul className="divide-y divide-gray-200 dark:divide-gray-800">
          {fees.children.map((c, i) => (
            <Child key={c.id ?? i} child={c} />
          ))}
        </ul>
        <p className="flex flex-wrap justify-between gap-2 border-t border-gray-200 pt-3 font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90">
          <span>{fees.complete ? t('family.total') : t('family.scopeTotal')}</span>
          <span data-testid="family-fees-total">{formatMoney(fees.total, locale)}</span>
        </p>
      </Card>
      <StaffCard tenantId={tenantId} familyId={familyId} data={data} actions={actions} />
    </>
  );
}

function Child({ child: c }: { child: FamilyFeeChild }) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const school = establishmentName(c.establishment, locale);
  const level = c.currentEnrollment?.level;
  return (
    <li
      className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5"
      data-testid="family-fee-child"
    >
      <div className="min-w-0 flex-1 basis-48 text-sm text-gray-600 dark:text-gray-400">
        <PersonName
          names={c}
          order="natural"
          context="table"
          className="font-medium text-gray-800 dark:text-white/90"
        />
        <span className="block">
          {level && `${label(level, locale)} · `}
          {school}
          {c.inScope && c.state === 'CHARGED' && (
            <>
              {' · '}
              {c.discount ? (
                <>
                  {t(`type.${c.discount.type}`)}{' '}
                  <DiscountValueText rate={c.discount.rate} amount={c.discount.amount} />
                </>
              ) : (
                t('family.normal')
              )}
            </>
          )}
        </span>
      </div>
      {!c.inScope ? (
        <span className="text-sm text-gray-600 dark:text-gray-400" data-testid="family-fee-other">
          {t('family.other')}
        </span>
      ) : !c.state ? (
        <span className="text-sm text-gray-600 dark:text-gray-400">{t('family.notEnrolled')}</span>
      ) : c.state === 'PLAN_NOT_ACTIVE' ? (
        <span className="text-sm text-gray-600 dark:text-gray-400">{t('family.draft')}</span>
      ) : (
        <span className="flex items-center gap-2">
          {c.state === 'PRICE_MISSING' && (
            <Badge color="warning" size="sm">
              {t('student.priceMissing')}
            </Badge>
          )}
          <strong className="font-semibold text-gray-800 dark:text-white/90">
            <Amount value={c.total ?? '0.000'} />
          </strong>
        </span>
      )}
      {c.inScope && c.id && c.state && (
        <Link
          href={`/students/${c.id}?tab=fees`}
          prefetch={false}
          aria-label={t('family.detailNamed', { name: displayName(c, locale, 'natural').text })}
          className={buttonVariants({
            variant: 'ghost',
            size: 'sm',
            className: 'text-brand-600 max-md:h-11 dark:text-brand-400',
          })}
          data-testid="family-fee-detail"
        >
          {t('family.detail')}
        </Link>
      )}
      {(c.formerSchools ?? []).map((f) => {
        const former = establishmentName(f.establishment, locale);
        return (
          <div
            key={f.academicYearId}
            className="flex w-full items-center gap-3 text-sm text-gray-600 dark:text-gray-400"
            data-testid="family-fee-former"
          >
            <span className="min-w-0 flex-1">{t('family.former', { school: former })}</span>
            <strong className="font-semibold text-gray-800 dark:text-white/90">
              <Amount value={f.total} />
            </strong>
            <Link
              href={`/student-fees/${f.establishment.id}/${f.academicYearId}/${c.id}`}
              prefetch={false}
              aria-label={t('family.formerNamed', {
                name: displayName(c, locale, 'natural').text,
                school: former,
              })}
              className={buttonVariants({
                variant: 'ghost',
                size: 'sm',
                className: 'text-brand-600 max-md:h-11 dark:text-brand-400',
              })}
            >
              {t('family.detail')}
            </Link>
          </div>
        );
      })}
    </li>
  );
}

function StaffCard({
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
    <Card
      title={t('staff.title')}
      testId="staff-mark"
      actions={
        data.canManage && (
          <Button
            variant="outline"
            className="max-md:h-11"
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
      <p className="text-sm text-gray-600 dark:text-gray-400" data-testid="staff-mark-text">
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
    </Card>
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
        <section
          data-testid="staff-rules"
          className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm dark:border-gray-800 dark:bg-white/3"
        >
          <h3 className="font-semibold text-gray-800 dark:text-white/90">{t('staff.rule')}</h3>
          <dl className="flex flex-col gap-1.5">
            {rules.map((r) => (
              <Row key={r.establishment} label={`${r.establishment} · ${r.names.join(', ')}`}>
                <DiscountValueText rate={r.staff.rate} amount={r.staff.amount} />
              </Row>
            ))}
          </dl>
          <p className="text-gray-600 dark:text-gray-400">{t('staff.better')}</p>
        </section>
      )}
    </FeeFormDialog>
  );
}
