'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useHydrated } from '@/components/use-hydrated';
import { label } from '@/features/setup/catalog-label';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { Card, DoneStatus, PersonName } from '@/features/students/components/bits';
import { ConfirmDialog } from '@/features/students/components/ConfirmDialog';
import { BalanceStats } from '@/features/payments/components/BalanceStats';
import {
  CreditCards,
  type FamilyMoneyActions,
  LastPayments,
} from '@/features/payments/components/FamilyMoney';
import type { FamilyMoney } from '@/features/payments/data';
import { amountText } from '@/features/payments/format';
import { displayName, establishmentName } from '@/features/students/names';
import { Link } from '@/i18n/navigation';
import { todayInTunis } from '@/lib/dates';
import { compareAmounts, formatMoney, isZero, subtractAmounts, sumAmounts } from '@/lib/money';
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
 * Fees and money on the family page (F-104 AC-16, AC-27, AC-42; F-105 AC-17, AC-24 to AC-27, screen
 * 8b): the balance of a school and its credit, one line per child, the last payments, the staff
 * mark. A child of another establishment has a name and a school, never an amount.
 */
export function FamilyFeesCard({
  tenantId,
  familyId,
  data,
  money,
  actions,
}: {
  tenantId: string;
  familyId: string;
  /** `null`: failed to load. */
  data: FamilyFeesData | null;
  /** Credit and last payments (F-105). */
  money?: FamilyMoney & {
    actions: FamilyMoneyActions;
    /** Suspended organization. */
    readOnly?: boolean;
  };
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
  const balances = fees.balances ?? [];
  if (fees.children.length === 0 && balances.length === 0) return null;
  const several = balances.length > 1;
  const first = balances[0];
  const card = fees.children.length > 0 && <FeesCard data={data} />;
  return (
    <div className="flex flex-col gap-5" data-testid="family-money">
      {first && (
        <section className="flex flex-col gap-3">
          {several && (
            <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
              {establishmentName(first.establishment, locale)}
            </h2>
          )}
          <BalanceStats balance={first} testId="family-balance" />
        </section>
      )}
      {money && (
        <CreditCards
          tenantId={tenantId}
          balances={balances}
          accounts={money.accounts}
          actions={money.actions}
          readOnly={money.readOnly}
        />
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        {card}
        <div className="flex min-w-0 flex-col gap-5">
          {money && (
            <LastPayments payments={money.payments} refunds={money.refunds} showSchool={several} />
          )}
          {card && (
            <StaffCard tenantId={tenantId} familyId={familyId} data={data} actions={actions} />
          )}
        </div>
      </div>
    </div>
  );
}

/** One line per child, one per school when there are several, and what is left. */
function FeesCard({ data: { fees } }: { data: FamilyFeesData }) {
  const t = useTranslations('fees');
  const tp = useTranslations('payments');
  const locale = useLocale();
  const balances = fees.balances ?? [];
  const several = balances.length > 1;
  const ofYear = sumAmounts(
    fees.children.flatMap((c) => [
      c.left ?? c.total ?? '0.000',
      ...(c.formerSchools ?? []).map((f) => f.left ?? f.total),
    ]),
  );
  const left = balances.length > 0 ? sumAmounts(balances.map((b) => b.left)) : ofYear;
  // The balance counts every school year; the lines above, the current one.
  const otherYears = compareAmounts(left, ofYear) > 0 ? subtractAmounts(left, ofYear) : null;
  return (
    <Card title={t('family.title')} testId="family-fees">
      <ul className="divide-y divide-gray-200 dark:divide-gray-800">
        {fees.children.map((c, i) => (
          <Child key={c.id ?? i} child={c} />
        ))}
      </ul>
      {otherYears && (
        <p
          className="flex flex-wrap justify-between gap-2 text-sm text-gray-600 dark:text-gray-400"
          data-testid="family-other-years"
        >
          <span>{t('family.otherYears')}</span>
          <span>{t('student.left', { amount: amountText(otherYears) })}</span>
        </p>
      )}
      {several && (
        <Table data-testid="family-schools">
          <TableHeader>
            <TableRow>
              <TableHead>{t('family.school')}</TableHead>
              <TableHead className="text-end">{tp('balance.paid')}</TableHead>
              <TableHead className="text-end">{tp('effect.covered')}</TableHead>
              <TableHead className="text-end">{tp('balance.left')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {balances.map((b) => (
              <TableRow key={b.establishment.id} data-testid="family-school">
                <TableHead scope="row" className="whitespace-normal">
                  {establishmentName(b.establishment, locale)}
                </TableHead>
                <TableCell className="text-end">
                  <Amount value={b.paid} />
                </TableCell>
                <TableCell className="text-end">
                  <Amount value={b.covered} />
                </TableCell>
                <TableCell className="text-end font-semibold">
                  <Amount value={b.left} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <p className="flex flex-wrap justify-between gap-2 border-t border-gray-200 pt-3 font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90">
        <span>
          {several && fees.complete
            ? t('family.total')
            : t('family.scopeTotal', { n: Math.max(1, balances.length) })}
        </span>
        <span data-testid="family-fees-total">{formatMoney(left, locale)}</span>
      </p>
    </Card>
  );
}

/** "reste 1 830,000 / sur 2 950,000". */
function LeftOf({ left, total }: { left?: string | null; total: string }) {
  const t = useTranslations('fees');
  return (
    <span className="text-end text-sm" data-testid="family-left">
      <strong className="font-semibold text-gray-800 dark:text-white/90">
        {t('student.left', { amount: amountText(left ?? total) })}
      </strong>
      {left && !isZero(total) && (
        <span className="block text-gray-600 dark:text-gray-400">
          {t('family.of', { amount: amountText(total) })}
        </span>
      )}
    </span>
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
          <LeftOf left={c.left} total={c.total ?? '0.000'} />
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
            <LeftOf left={f.left} total={f.total} />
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
