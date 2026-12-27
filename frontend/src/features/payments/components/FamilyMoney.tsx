'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useHydrated } from '@/components/use-hydrated';
import { Amount } from '@/features/fees/components/bits';
import { Card, DoneStatus } from '@/features/students/components/bits';
import { establishmentName } from '@/features/students/names';
import type { EstablishmentRef } from '@/features/students/types';
import { Link } from '@/i18n/navigation';
import { todayInTunis } from '@/lib/dates';
import { formatMoney, isZero, subtractAmounts } from '@/lib/money';
import type { recordRefund, spendCredit } from '../actions';
import type { InSchool } from '../data';
import { dayText, isolate, receiptNumber } from '../format';
import { newPaymentHref, paymentHref } from '../links';
import type { FamilyAccount, FamilyBalance, PaymentListItem, PaymentReversal } from '../types';
import { PaymentStatusBadge, SUSPENDED_ID, SuspendedReason } from './bits';
import { RefundDialog, UseCreditDialog } from './CreditDialogs';

/** Money on the family page (F-105 screen 8b): new payment, credit, last payments. */
export type PayingSchool = {
  id: string;
  name: string;
  /** `null`: the balance did not load. */
  left: string | null;
};

/** One school: a link. Several: "Pour quel établissement ?" first (AC-1, README choice 11). */
export function NewPaymentButton({
  familyId,
  schools,
}: {
  familyId: string;
  schools: PayingSchool[];
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  if (schools.length === 0) return null;
  if (schools.length === 1) {
    return (
      <Link
        href={newPaymentHref(schools[0].id, familyId)}
        prefetch={false}
        className={buttonVariants({ variant: 'pay', className: 'h-11 w-full sm:w-auto' })}
        data-testid="family-new-payment"
      >
        {t('new')}
      </Link>
    );
  }
  return (
    <>
      <Button
        variant="pay"
        className="h-11 w-full sm:w-auto"
        disabled={!hydrated}
        onClick={() => setOpen(true)}
        data-testid="family-new-payment"
      >
        {t('new')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          closeLabel={t('close')}
          className={SHEET_CONTENT}
          data-testid="pick-establishment"
        >
          <DialogHeader>
            <DialogTitle>{t('family.pick')}</DialogTitle>
            <DialogDescription>{t('family.pickHelp')}</DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col gap-2.5">
            {schools.map((s) => (
              <li key={s.id}>
                <Link
                  href={newPaymentHref(s.id, familyId)}
                  prefetch={false}
                  className={buttonVariants({
                    variant: 'outline',
                    className: 'h-auto min-h-11 w-full py-2 text-center whitespace-normal',
                  })}
                  data-testid="pick-establishment-option"
                >
                  {s.left
                    ? t('family.schoolLeft', {
                        school: isolate(s.name),
                        amount: formatMoney(s.left, locale),
                      })
                    : s.name}
                </Link>
              </li>
            ))}
          </ul>
          <DialogFooter className={SHEET_FOOTER}>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t('close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export type FamilyMoneyActions = { spendCredit: typeof spendCredit; refund: typeof recordRefund };

/** Credit belongs to the family in one school (AC-24): one card for each. */
export function CreditCards({
  tenantId,
  balances,
  accounts,
  actions,
  readOnly = false,
}: {
  tenantId: string;
  balances: ReadonlyArray<FamilyBalance & { establishment: EstablishmentRef }>;
  accounts: readonly FamilyAccount[];
  actions: FamilyMoneyActions;
  /** Suspended organization: the API still says what the role may do. */
  readOnly?: boolean;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const hydrated = useHydrated();
  const [opened, setOpened] = useState<{
    kind: 'use' | 'refund';
    account: FamilyAccount;
  } | null>(null);
  const [saved, setSaved] = useState(false);
  const open = (kind: 'use' | 'refund', id: string) => {
    const account = accounts.find((a) => a.establishment.id === id);
    if (!account) return;
    setSaved(false);
    setOpened({ kind, account });
  };
  const dialog = {
    tenantId,
    onClose: () => setOpened(null),
    onDone: () => {
      setOpened(null);
      setSaved(true);
    },
  };
  // Without credit the account is not loaded any more: the dialog stays, with the balance of now,
  // because it may be waiting for a lost answer.
  const schoolId = opened?.account.establishment.id;
  const now = balances.find((b) => b.establishment.id === schoolId);
  const account =
    accounts.find((a) => a.establishment.id === schoolId) ??
    (opened && now ? { ...opened.account, balance: now } : opened?.account);
  return (
    <>
      <DoneStatus message={saved ? t('saved') : null} />
      {readOnly && balances.some((b) => !isZero(b.credit)) && <SuspendedReason />}
      {balances
        .filter((b) => !isZero(b.credit))
        .map((b) => {
          const { id } = b.establishment;
          const school = establishmentName(b.establishment, locale);
          const may = accounts.find((a) => a.establishment.id === id)?.allowedActions ?? [];
          const amount = formatMoney(b.credit, locale);
          const notCashed = subtractAmounts(b.credit, b.refundableCredit);
          const named = (label: string) =>
            balances.length > 1 ? t('pair', { label, value: isolate(school) }) : undefined;
          return (
            <Card
              key={id}
              testId="family-credit"
              title={
                balances.length > 1
                  ? t('family.creditAt', { school: isolate(school), amount })
                  : t('family.credit', { amount })
              }
              actions={
                (may.includes('USE_CREDIT') || may.includes('REFUND')) && (
                  <span className="flex flex-wrap gap-2.5 max-sm:w-full max-sm:*:flex-1">
                    {may.includes('USE_CREDIT') && (
                      <Button
                        variant="outline"
                        className="h-11"
                        disabled={!hydrated || readOnly}
                        aria-describedby={readOnly ? SUSPENDED_ID : undefined}
                        aria-label={named(t('dialog.useConfirm'))}
                        onClick={() => open('use', id)}
                        data-testid="credit-use"
                      >
                        {t('dialog.useConfirm')}
                      </Button>
                    )}
                    {may.includes('REFUND') && (
                      <Button
                        variant="outline"
                        className="h-11"
                        disabled={!hydrated || readOnly}
                        aria-describedby={readOnly ? SUSPENDED_ID : undefined}
                        aria-label={named(t('dialog.refundConfirm'))}
                        onClick={() => open('refund', id)}
                        data-testid="credit-refund"
                      >
                        {t('dialog.refundConfirm')}
                      </Button>
                    )}
                  </span>
                )
              }
            >
              <p className="text-sm text-gray-600 dark:text-gray-400">
                {t('family.creditHelp')}
                {!isZero(notCashed) && (
                  <span data-testid="credit-not-cashed">
                    {' '}
                    {t('family.notCashed', { amount: formatMoney(notCashed, locale) })}
                  </span>
                )}
              </p>
            </Card>
          );
        })}
      {account && opened?.kind === 'use' && (
        <UseCreditDialog {...dialog} account={account} action={actions.spendCredit} />
      )}
      {account && opened?.kind === 'refund' && (
        <RefundDialog
          {...dialog}
          establishmentId={account.establishment.id}
          family={account.family}
          balance={account.balance}
          action={actions.refund}
        />
      )}
    </>
  );
}

export function LastPayments({
  payments,
  refunds,
  showSchool,
}: {
  /** `null`: failed to load. */
  payments: ReadonlyArray<InSchool<PaymentListItem>> | null;
  refunds: ReadonlyArray<InSchool<PaymentReversal>>;
  showSchool: boolean;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const school = (e: EstablishmentRef) => (showSchool ? [establishmentName(e, locale)] : []);
  return (
    <Card title={t('family.last')} testId="family-payments">
      {payments === null ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {t('loadError')}
        </p>
      ) : payments.length + refunds.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('family.none')}</p>
      ) : (
        <ul className="divide-y divide-gray-200 text-sm dark:divide-gray-800">
          {payments.map((p) => {
            const cancelled = p.status === 'CANCELLED';
            return (
              <li
                key={p.id}
                className="flex items-center justify-between gap-3 py-2.5"
                data-testid="family-payment"
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2">
                    <Link
                      href={paymentHref({ establishmentId: p.establishment.id, paymentId: p.id })}
                      prefetch={false}
                      className="inline-flex items-center whitespace-nowrap text-brand-600 tabular-nums hover:underline max-md:min-h-11 dark:text-brand-400"
                    >
                      {receiptNumber(p.receipt)}
                    </Link>
                    <PaymentStatusBadge status={p.status} />
                  </span>
                  <span className="block meta-line">
                    {[
                      dayText(p.paymentDate),
                      p.methods.map((m) => t(`method.${m.method}`)).join(' + '),
                      ...school(p.establishment),
                    ].join(' · ')}
                  </span>
                </span>
                {cancelled ? (
                  <s className="text-gray-600">
                    <Amount value={p.total} />
                  </s>
                ) : (
                  <strong className="font-semibold text-gray-800 dark:text-white/90">
                    <Amount value={p.total} />
                  </strong>
                )}
              </li>
            );
          })}
          {refunds.map((r) => (
            <li
              key={r.refundId ?? r.at}
              className="flex items-center justify-between gap-3 py-2.5"
              data-testid="family-refund"
            >
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-x-2 font-medium text-gray-800 dark:text-white/90">
                  {t('list.refund')}
                  {r.refundCancelled && (
                    <Badge color="light" size="sm">
                      {t('status.CANCELLED')}
                    </Badge>
                  )}
                </span>
                <span className="block meta-line">
                  {[
                    dayText(todayInTunis(new Date(r.at))),
                    ...(r.method ? [t(`method.${r.method}`)] : []),
                    ...school(r.establishment),
                  ].join(' · ')}
                </span>
              </span>
              <strong className="font-semibold text-gray-800 dark:text-white/90">
                <Amount value={subtractAmounts('0.000', r.amount)} />
              </strong>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
