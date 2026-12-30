import { useLocale, useTranslations } from 'next-intl';
import { Notice } from '@/components/Notice';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { formatMoney, isZero, sumAmounts } from '@/lib/money';
import { dayText } from '../../format';
import type { ChequeGroup, GridTotals, MoneyOverview, MoneyTotals } from '../../types';
import { Centered } from '../../components/bits';

/** Totals of the OWNER on one line (F-106 AC-29; README, choice 13). Never rendered for the others. */
function TotalsLine({
  items,
}: {
  items: Array<{ key: string; label: string; value: string; more?: string; late?: boolean }>;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  return (
    <section
      aria-label={t('totals.label')}
      className="flex flex-wrap gap-x-8 gap-y-2 rounded-xl border bg-card px-4 py-3"
      data-testid="money-totals"
    >
      {items.map((i) => (
        <p key={i.key} className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm text-muted-foreground">{i.label}</span>
          <strong
            className={i.late ? 'font-semibold text-destructive' : 'font-semibold'}
            data-testid={`total-${i.key}`}
          >
            {formatMoney(i.value, locale)}
          </strong>
          {i.more && <span className="text-sm text-muted-foreground">{i.more}</span>}
        </p>
      ))}
    </section>
  );
}

export function GridTotalsLine({ totals }: { totals: GridTotals }) {
  const t = useTranslations('tracking');
  return (
    <TotalsLine
      items={[
        {
          key: 'late',
          label: t('totals.late'),
          value: totals.late,
          more: t('totals.students', { n: totals.lateStudents }),
          late: !isZero(totals.late),
        },
        { key: 'to-come', label: t('totals.toCome'), value: totals.toCome },
        { key: 'cheques', label: t('totals.cheques'), value: totals.covered },
      ]}
    />
  );
}

const sumOf = (totals: MoneyTotals, groups: readonly ChequeGroup[]) =>
  sumAmounts(totals.cheques.filter((c) => groups.includes(c.group)).map((c) => c.total));

export function MoneyTotalsLine({
  totals,
  found,
}: {
  totals: MoneyTotals;
  /** With filters: the total of the lines found. */
  found?: string | null;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  const toDeposit = sumOf(totals, ['TO_DEPOSIT']);
  return (
    <TotalsLine
      items={[
        {
          key: 'late',
          label: t('totals.lateToday'),
          value: totals.late,
          more: t('totals.families', { n: totals.lateFamilies }),
          late: !isZero(totals.late),
        },
        { key: 'to-come', label: t('totals.toCome'), value: totals.toCome },
        {
          key: 'cheques',
          label: t('totals.cheques'),
          // Rejected ones are due again: they are not held any more.
          value: sumOf(totals, ['TO_DEPOSIT', 'UPCOMING', 'DEPOSITED']),
          more: isZero(toDeposit)
            ? undefined
            : t('totals.toDeposit', { amount: formatMoney(toDeposit, locale) }),
        },
        ...(found ? [{ key: 'found', label: t('totals.found'), value: found }] : []),
      ]}
    />
  );
}

/** AC-36: their debt is not counted, so the numbers around are not the whole truth. */
export function UnpricedNotice({ n, canOpen }: { n: number; canOpen: boolean }) {
  const t = useTranslations('tracking');
  if (n === 0) return null;
  return (
    <Notice
      tone="warning"
      role="note"
      testId="unpriced-students"
      title={t('empty.unpricedTitle', { n })}
      action={canOpen && <OpenPlan />}
    >
      {t('empty.unpriced')}
    </Notice>
  );
}

export function OpenPlan() {
  const t = useTranslations('tracking');
  return (
    <Link
      href="/fee-plan"
      prefetch={false}
      className={buttonVariants({ variant: 'outline', size: 'sm' })}
      data-testid="open-fee-plan"
    >
      {t('empty.openPlan')}
    </Link>
  );
}

/** AC-35: MySchool cannot say that nobody is late when no price is active. */
export function PlanNotActive({ canOpen }: { canOpen: boolean }) {
  const t = useTranslations('tracking');
  return (
    <Centered
      title={t('empty.planTitle')}
      description={t('empty.plan')}
      testId="plan-not-active"
      className="border bg-card"
    >
      {canOpen && <OpenPlan />}
    </Centered>
  );
}

/** AC-35: a new year began and its prices are not active: only the debts of the years before are known. */
export function YearPlanOff({ canOpen }: { canOpen: boolean }) {
  const t = useTranslations('tracking');
  return (
    <Notice
      tone="warning"
      role="note"
      testId="year-plan-off"
      title={t('empty.planTitle')}
      action={canOpen && <OpenPlan />}
    >
      {t('empty.planYear')}
    </Notice>
  );
}

/** Never "nobody is late" when it is not known: numbers not loaded, or a year without active prices. */
export function NobodyLate({ overview }: { overview: MoneyOverview | null }) {
  const t = useTranslations('tracking');
  if (!overview?.yearCharged) {
    return (
      <Centered
        title={t('empty.unknownTitle')}
        description={overview ? t('empty.planYear') : t('home.failed')}
        testId="late-unknown"
      />
    );
  }
  return (
    <Centered
      title={t('empty.nobodyTitle')}
      description={
        overview.nextDueDate && t('empty.nextDue', { date: dayText(overview.nextDueDate) })
      }
      testId="nobody-late"
    />
  );
}
