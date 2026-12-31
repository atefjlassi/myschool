'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { NavTabs } from '@/components/NavTabs';
import { Notice } from '@/components/Notice';
import { Section } from '@/components/Section';
import { WarningCallout } from '@/components/WarningCallout';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { DoneStatus } from '@/features/students/components/bits';
import { BalanceStats } from '@/features/payments/components/BalanceStats';
import { OpeningBalanceNote } from '@/features/opening-balances/components/OpeningBalanceNote';
import { openingBalancesHref } from '@/features/opening-balances/links';
import { newPaymentHref } from '@/features/payments/links';
import { Link } from '@/i18n/navigation';
import { formatMoney, isZero, sumAmounts } from '@/lib/money';
import { cn } from '@/lib/utils';
import { monthName, planHref } from '../plan';
import { addMonths, chargedPrice, discountedFees, sumMoney } from '../student';
import type {
  cancelSubscription,
  correctInstallment,
  endDiscount,
  endSubscription,
  giveDiscount,
  setFirstMonth,
  subscribe,
} from '../student-actions';
import type { StudentFeesData } from '../student-data';
import type { DiscountType, StudentFeeRef } from '../types';
import { CorrectDialog, FirstMonthDialog } from './AmountDialogs';
import { feeName } from './bits';
import { EndDiscountDialog, IndividualDiscountDialog } from './DiscountDialogs';
import { Empty, Note } from './FeePlanView';
import { LateFigure } from './LateFigure';
import { LineButton } from './LineButton';
import { SchoolYear } from './SchoolYear';
import { AddSubscriptionDialog, EndSubscriptionDialog } from './SubscriptionDialogs';

export type StudentFeeActions = {
  subscribe: typeof subscribe;
  endSubscription: typeof endSubscription;
  cancelSubscription: typeof cancelSubscription;
  giveDiscount: typeof giveDiscount;
  endDiscount: typeof endDiscount;
  correct: typeof correctInstallment;
  setFirstMonth: typeof setFirstMonth;
};

type Opened =
  | { kind: 'subscribe' | 'give' | 'first' }
  | { kind: 'endSubscription' | 'endDiscount' | 'correct'; id: string }
  | null;

type Props = {
  tenantId: string;
  student: { id: string; name: string; familyId: string };
  data: StudentFeesData;
  /** `YYYY-MM-DD` in Tunis. */
  today: string;
  /** "Nouveau paiement" (F-105): the four roles, unless the organization is suspended. */
  canPay?: boolean;
  /** Read from a school the student has left: no page of the family. */
  former?: boolean;
  actions: StudentFeeActions;
};

/**
 * Tab "Frais" of the student page (F-104 AC-14 to AC-21, AC-28, AC-29, AC-40;
 * docs/design/F-104-services-fee-plans, screen 3) with what is paid, covered and left (F-105 AC-16,
 * AC-17, screen 8a): what is late, the months of the year, then subscriptions and discounts.
 */
export function StudentFeesView(props: Props) {
  const t = useTranslations('fees');
  const { data, student } = props;
  return (
    <div className="flex flex-col gap-8" data-testid="student-fees">
      {data.choices.length > 1 && (
        <NavTabs
          label={t('student.year')}
          prefetch={false}
          tabs={data.choices.map((c) => ({
            href: `/students/${student.id}?tab=fees&enrollment=${c.id}`,
            testId: 'fees-year',
            current: c.id === data.chosenId,
            label: (
              <>
                <bdi dir="ltr">{c.year}</bdi> · {c.establishment}
              </>
            ),
          }))}
        />
      )}
      {data.failed ? (
        <Notice tone="destructive" role="alert" testId="fees-error">
          {t('loadError')}
        </Notice>
      ) : data.view ? (
        <Fees key={data.chosenId} {...props} view={data.view} />
      ) : (
        <Empty
          testId="fees-not-enrolled"
          title={t('student.notEnrolledTitle')}
          text={t('student.notEnrolled')}
        />
      )}
    </div>
  );
}

function Fees({
  tenantId,
  student,
  view,
  today,
  canPay = false,
  former = false,
  actions,
}: Props & { view: NonNullable<StudentFeesData['view']> }) {
  const t = useTranslations('fees');
  const tp = useTranslations('payments');
  const locale = useLocale();
  const hydrated = useHydrated();
  const [opened, setOpened] = useState<Opened>(null);
  const [saved, setSaved] = useState(false);
  const ending = useSetupAction();
  const { fees, plan, services, months, levelId, canManage, canSubscribe } = view;
  const { state } = fees;
  const charged = state !== 'PLAN_NOT_ACTIVE';
  const ended = state === 'ENDED';
  const now = today.slice(0, 7);
  const money = sumMoney(fees.installments, today);
  const feeRef: StudentFeeRef = {
    establishmentId: fees.establishment.id,
    academicYearId: fees.academicYearId,
    studentId: student.id,
  };
  const open = (next: Opened) => {
    setSaved(false);
    ending.setFailure(null);
    setOpened(next);
  };
  const close = () => setOpened(null);
  const done = () => {
    close();
    setSaved(true);
  };
  const service = (id: string) => services.find((s) => s.id === id);
  const serviceName = (id: string) => {
    const s = service(id);
    return s ? feeName(s, locale) : '';
  };
  const picked = <T extends { id: string }>(items: T[], kind: string) =>
    opened && 'id' in opened && opened.kind === kind
      ? items.find((x) => x.id === opened.id)
      : undefined;
  const subscription = picked(fees.subscriptions, 'endSubscription');
  const discount = picked(fees.discounts, 'endDiscount');
  const installment = picked(fees.installments, 'correct');
  const typeName = (type: DiscountType, rank?: number | null) =>
    type === 'SIBLING' && rank ? t('siblingRank', { n: rank }) : t(`type.${type}`);

  const credit = fees.familyCredit ?? '0.000';
  const opening = fees.openingBalance ?? null;
  // A debt from before is late like the others, and is not in the amounts of the year (F-110 AC-6).
  const debt = opening?.kind === 'OWED' ? opening : null;
  const late = debt?.dueDate && debt.dueDate < today ? debt.left : '0.000';
  const hasMoney = fees.installments.length > 0 || !isZero(credit) || !!opening;
  const planLink = plan && planHref(feeRef);
  const actionLinks = (canPay || !former) && (
    <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:w-full">
      {!former && (
        <Link
          href={`/families/${student.familyId}`}
          prefetch={false}
          className={buttonVariants({ variant: 'outline' })}
          data-testid="student-family-page"
        >
          {tp('savedPage.family')}
        </Link>
      )}
      {canPay && (
        <Link
          href={newPaymentHref(fees.establishment.id, student.familyId)}
          prefetch={false}
          className={buttonVariants({ className: 'max-sm:order-first' })}
          data-testid="student-new-payment"
        >
          {tp('new')}
        </Link>
      )}
    </div>
  );

  return (
    <>
      <DoneStatus message={saved ? t('saved') : null} />
      {state === 'PLAN_NOT_ACTIVE' && (
        <Empty testId="fees-draft" title={t('student.draftTitle')} text={t('student.draft')}>
          {canManage && (
            <Link href={planHref(feeRef)} className={buttonVariants()}>
              {t('student.openPlan')}
            </Link>
          )}
        </Empty>
      )}
      {state === 'PRICE_MISSING' && (
        <WarningCallout
          testId="fees-price-missing"
          action={
            canManage &&
            planLink && (
              <Link href={planLink} className={buttonVariants({ variant: 'outline' })}>
                {t('student.addPrice')}
              </Link>
            )
          }
        >
          <span>
            <strong className="font-medium">{t('student.missingTitle')}</strong>{' '}
            {t('student.missing')}
          </span>
        </WarningCallout>
      )}
      {ended && <Note testId="fees-ended">{t('student.ended')}</Note>}

      {charged ? (
        <SchoolYear
          installments={fees.installments}
          student={student.name}
          year={fees.academicYearLabel}
          total={fees.total}
          today={today}
          canCorrect={view.canCorrect}
          typeName={typeName}
          disabled={!hydrated}
          onCorrect={(id) => open({ kind: 'correct', id })}
          summary={
            hasMoney ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <LateFigure
                    late={sumAmounts([money.late, late])}
                    left={sumAmounts([money.left, debt?.left ?? '0.000'])}
                    testId="fees-late"
                  />
                  {actionLinks}
                </div>
                <BalanceStats
                  testId="fees-balance"
                  balance={{
                    paid: fees.paid ?? '0.000',
                    covered: fees.covered ?? '0.000',
                    left: sumAmounts([fees.left ?? fees.total, debt?.left ?? '0.000']),
                    credit,
                  }}
                />
                {opening && (
                  <OpeningBalanceNote
                    balance={opening}
                    editHref={
                      canManage && canPay ? openingBalancesHref(fees.establishment.id) : undefined
                    }
                  />
                )}
              </>
            ) : (
              actionLinks
            )
          }
        />
      ) : (
        actionLinks
      )}

      <div
        className={cn(
          'grid items-start gap-x-14 gap-y-8 border-t pt-8',
          charged && 'lg:grid-cols-2',
        )}
      >
        <Section
          title={t('student.subscriptions')}
          testId="fees-subscriptions"
          actions={
            canSubscribe && (
              <Button
                variant="outline"
                disabled={!hydrated}
                aria-label={t('student.addNamed')}
                onClick={() => open({ kind: 'subscribe' })}
                data-testid="subscription-add"
              >
                {t('student.add')}
              </Button>
            )
          }
        >
          {fees.subscriptions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('student.noSubscription')}</p>
          ) : (
            <ul className="divide-y">
              {fees.subscriptions.map((s) => {
                const fee = plan?.fees.find((f) => f.schoolServiceId === s.schoolServiceId);
                const price =
                  fee && levelId
                    ? chargedPrice(fee, levelId, s.fromMonth > now ? s.fromMonth : now)
                    : null;
                const over = !!s.toMonth && s.toMonth < now;
                return (
                  <Line
                    key={s.id}
                    testId="subscription"
                    title={serviceName(s.schoolServiceId)}
                    badges={
                      <>
                        {s.priceMissing && (
                          <Badge variant="warning" data-testid="subscription-no-price">
                            {t('student.priceMissing')}
                          </Badge>
                        )}
                        {over && <Badge variant="outline">{t('student.over')}</Badge>}
                      </>
                    }
                    action={
                      s.canEnd &&
                      canSubscribe && (
                        <LineButton
                          label={t('student.end')}
                          name={t('student.endNamed', { name: serviceName(s.schoolServiceId) })}
                          disabled={!hydrated}
                          onClick={() => open({ kind: 'endSubscription', id: s.id })}
                          testId="subscription-end"
                        />
                      )
                    }
                  >
                    <Months from={s.fromMonth} to={s.toMonth} />
                    {fee && price && (
                      <>
                        {' · '}
                        {formatMoney(price, locale)} {t(`per.${fee.rhythm}`)}
                      </>
                    )}
                  </Line>
                );
              })}
            </ul>
          )}
        </Section>

        {charged && plan && (
          <Section
            title={t('student.discount')}
            testId="fees-discounts"
            actions={
              canManage &&
              !ended &&
              fees.installments.length > 0 && (
                <Button
                  variant="outline"
                  disabled={!hydrated}
                  onClick={() => open({ kind: 'give' })}
                  data-testid="discount-give"
                >
                  {t('student.give')}
                </Button>
              )
            }
          >
            {fees.discounts.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('student.noDiscount')}</p>
            ) : (
              <>
                <ul className="divide-y">
                  {fees.discounts.map((d) => {
                    const name = typeName(d.type, d.childRank);
                    const over = !!d.toMonth && d.toMonth < now;
                    const names = discountedFees(d, plan).map((f) => feeName(f, locale));
                    return (
                      <Line
                        key={d.id}
                        testId="discount"
                        title={
                          <>
                            <strong className="font-semibold">
                              <DiscountValueText rate={d.rate} amount={d.amount} />
                            </strong>{' '}
                            {name}
                          </>
                        }
                        badges={over && <Badge variant="outline">{t('student.over')}</Badge>}
                        action={
                          canManage &&
                          !ended &&
                          !over && (
                            <LineButton
                              label={t('student.end')}
                              name={t('endDiscount.title', { name })}
                              disabled={!hydrated}
                              onClick={() => open({ kind: 'endDiscount', id: d.id })}
                              testId="discount-end"
                            />
                          )
                        }
                      >
                        {names.length > 0 && <>{t('student.on', { fees: names.join(', ') })} · </>}
                        <Months from={d.fromMonth} to={d.toMonth} />
                        {d.reason && (
                          <span className="block" data-testid="discount-reason-text">
                            <bdi>{t('student.correctedWhy', { reason: d.reason })}</bdi>
                          </span>
                        )}
                      </Line>
                    );
                  })}
                </ul>
                {fees.discounts.some((d) => d.type !== 'INDIVIDUAL') && (
                  <p className="text-sm text-muted-foreground">{t('student.automatic')}</p>
                )}
              </>
            )}
          </Section>
        )}
      </div>

      {canManage && charged && !ended && fees.firstMonth && typeof fees.version === 'number' && (
        <p className="flex flex-wrap items-center gap-x-2 text-sm" data-testid="fees-first-month">
          {t('student.firstMonth')} :
          <strong className="font-medium">{monthName(fees.firstMonth, locale)}</strong>
          <LineButton
            label={t('edit')}
            name={`${t('edit')} : ${t('student.firstMonth')}`}
            disabled={!hydrated}
            onClick={() => open({ kind: 'first' })}
            testId="first-month-edit"
          />
        </p>
      )}

      {opened?.kind === 'subscribe' && (
        <AddSubscriptionDialog
          tenantId={tenantId}
          feeRef={feeRef}
          services={services.filter((s) => s.active)}
          subscriptions={fees.subscriptions}
          months={months}
          canManage={canManage}
          active={charged}
          action={actions.subscribe}
          onClose={close}
          onDone={done}
        />
      )}
      {subscription && (
        <EndSubscriptionDialog
          tenantId={tenantId}
          feeRef={feeRef}
          subscription={subscription}
          serviceName={serviceName(subscription.schoolServiceId)}
          months={months}
          canManage={canManage}
          end={actions.endSubscription}
          cancel={actions.cancelSubscription}
          onClose={close}
          onDone={done}
        />
      )}
      {opened?.kind === 'give' && plan && (
        <IndividualDiscountDialog
          tenantId={tenantId}
          familyId={student.familyId}
          feeRef={feeRef}
          plan={plan}
          feeIds={new Set(fees.installments.map((i) => i.feeId))}
          siblings={view.children}
          months={months}
          action={actions.giveDiscount}
          onClose={close}
          onDone={done}
        />
      )}
      {discount && plan && (
        <EndDiscountDialog
          feeRef={feeRef}
          discount={discount}
          name={typeName(discount.type, discount.childRank)}
          period={onlyFee(discountedFees(discount, plan), locale)}
          months={months}
          pending={ending.pending}
          failure={ending.failure}
          onClose={close}
          onSubmit={(from) =>
            ending.run(
              () =>
                actions.endDiscount({
                  tenantId,
                  establishmentId: feeRef.establishmentId,
                  studentDiscountId: discount.id,
                  version: discount.version,
                  lastMonth: addMonths(from, -1),
                }),
              { onSuccess: done },
            )
          }
        />
      )}
      {installment && (
        <CorrectDialog
          tenantId={tenantId}
          feeRef={feeRef}
          installment={installment}
          action={actions.correct}
          onClose={close}
          onDone={done}
        />
      )}
      {opened?.kind === 'first' && plan && fees.firstMonth && typeof fees.version === 'number' && (
        <FirstMonthDialog
          tenantId={tenantId}
          feeRef={feeRef}
          name={student.name}
          version={fees.version}
          current={fees.firstMonth}
          billingStart={plan.billingStartMonth}
          months={months}
          action={actions.setFirstMonth}
          onClose={close}
          onDone={done}
        />
      )}
    </>
  );
}

/** The fee named in "Scolarité, par mois", when the discount lowers only one. */
const onlyFee = (fees: ReturnType<typeof discountedFees>, locale: string) =>
  fees.length === 1 ? { fee: feeName(fees[0], locale), rhythm: fees[0].rhythm } : null;

/** "octobre 2026 → fin de l'année". */
export function Months({ from, to }: { from: string; to?: string | null }) {
  const t = useTranslations('fees');
  const locale = useLocale();
  return (
    <span>
      {t('range', {
        from: monthName(from, locale),
        to: to ? monthName(to, locale) : t('toEnd'),
      })}
    </span>
  );
}

/** "10 %" or "50,000 DT". */
export function DiscountValueText({
  rate,
  amount,
}: {
  rate?: string | null;
  amount?: string | null;
}) {
  const locale = useLocale();
  if (rate) return <bdi dir="ltr">{rate.replace('.', ',')} %</bdi>;
  return amount ? <>{formatMoney(amount, locale)}</> : null;
}

function Line({
  title,
  badges,
  action,
  testId,
  children,
}: {
  title: ReactNode;
  badges?: ReactNode;
  action?: ReactNode;
  testId: string;
  children: ReactNode;
}) {
  return (
    <li className="flex items-center justify-between gap-3 py-2.5" data-testid={testId}>
      <div className="min-w-0 text-sm text-muted-foreground">
        <span className="flex flex-wrap items-center gap-2 font-medium text-foreground">
          <span>{title}</span>
          {badges}
        </span>
        {children}
      </div>
      {action}
    </li>
  );
}
