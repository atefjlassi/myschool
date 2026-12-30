'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Notice } from '@/components/Notice';
import { Section, SectionStack } from '@/components/Section';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { BalanceStats } from '@/features/payments/components/BalanceStats';
import { CreditCards, type FamilyMoneyActions } from '@/features/payments/components/FamilyMoney';
import type { FamilyMoney } from '@/features/payments/data';
import { amountText } from '@/features/payments/format';
import { establishmentName } from '@/features/students/names';
import { todayInTunis } from '@/lib/dates';
import { compareAmounts, formatMoney, subtractAmounts, sumAmounts } from '@/lib/money';
import type { FamilyFeesData } from '../student-data';
import { lateAfter, stripMonths } from '../year-strip';
import { Amount } from './bits';
import { FamilyChildFees } from './FamilyChildFees';
import { LateFigure } from './LateFigure';
import { StripLegend } from './YearStrip';

export type FamilyMoneyProps = FamilyMoney & {
  actions: FamilyMoneyActions;
  /** Suspended organization. */
  readOnly?: boolean;
};

/**
 * Money of the family (F-104 AC-16, AC-42; F-105 AC-17, AC-24 to AC-26, screen 8b): what is late
 * today, the balance, and the school year of each child. A child of another establishment has a name
 * and a school, never an amount.
 */
export function FamilyFeesCard({
  tenantId,
  data,
  money,
}: {
  tenantId: string;
  /** `null`: failed to load. */
  data: FamilyFeesData | null;
  /** Credit and accounts (F-105). */
  money?: FamilyMoneyProps;
}) {
  const t = useTranslations('fees');
  if (!data) {
    return (
      <Section title={t('family.title')} testId="family-fees">
        <Notice tone="destructive" role="alert">
          {t('loadError')}
        </Notice>
      </Section>
    );
  }
  const { fees, strips } = data;
  const balances = fees.balances ?? [];
  if (fees.children.length === 0 && balances.length === 0) return null;
  const today = todayInTunis();
  const only = balances.length === 1 ? balances[0] : null;
  // Every school must have answered: a late amount that misses one would be wrong.
  const late =
    money && balances.length > 0 && money.accounts.length === balances.length
      ? lateAfter(
          money.accounts.flatMap((a) => a.installments),
          today,
        )
      : null;
  const months = stripMonths(Object.values(strips));
  return (
    <SectionStack data-testid="family-money">
      {(late !== null || only) && (
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          {late !== null && (
            <LateFigure
              late={late}
              left={sumAmounts(balances.map((b) => b.left))}
              testId="family-late"
            />
          )}
          {only && (
            <BalanceStats
              balance={only}
              leftLabel={fees.complete ? undefined : t('family.scopeTotal', { n: 1 })}
              testId="family-balance"
            />
          )}
        </div>
      )}
      {fees.children.length > 0 && (
        <Section title={t('family.title')} testId="family-fees">
          <ul className="divide-y">
            {fees.children.map((c, i) => (
              <FamilyChildFees
                key={c.id ?? i}
                child={c}
                strip={c.id ? strips[c.id] : undefined}
                months={months}
                today={today}
              />
            ))}
          </ul>
          <StripLegend strips={Object.values(strips)} />
          <Totals fees={fees} />
        </Section>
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
    </SectionStack>
  );
}

/** What the lines above do not say: other school years, and each school when there are several. */
function Totals({ fees }: { fees: FamilyFeesData['fees'] }) {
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
    <>
      {otherYears && (
        <p
          className="flex flex-wrap justify-between gap-2 text-muted-foreground"
          data-testid="family-other-years"
        >
          <span>{t('family.otherYears')}</span>
          <span>{t('student.left', { amount: amountText(otherYears) })}</span>
        </p>
      )}
      {several && (
        <Table
          className="max-sm:text-xs max-sm:[&_:is(th,td)]:px-1.5 [&_:is(th,td):first-child]:ps-0 [&_:is(th,td):last-child]:pe-0"
          data-testid="family-schools"
        >
          <TableHeader>
            <TableRow>
              <TableHead>{t('family.school')}</TableHead>
              <TableHead className="text-end max-sm:whitespace-normal">
                {tp('balance.paid')}
              </TableHead>
              <TableHead className="text-end max-sm:whitespace-normal">
                {tp('effect.covered')}
              </TableHead>
              <TableHead className="text-end max-sm:whitespace-normal">
                {tp('balance.left')}
              </TableHead>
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
                <TableCell className="text-end font-medium">
                  <Amount value={b.left} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {balances.length !== 1 && (
        <p className="flex flex-wrap justify-between gap-2 border-t pt-3 font-medium">
          <span>
            {several && fees.complete
              ? t('family.total')
              : t('family.scopeTotal', { n: Math.max(1, balances.length) })}
          </span>
          <span data-testid="family-fees-total">{formatMoney(left, locale)}</span>
        </p>
      )}
    </>
  );
}
