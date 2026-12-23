'use client';

import { ChevronDownIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { WarningCallout } from '@/components/WarningCallout';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { Card, DoneStatus } from '@/features/students/components/bits';
import { Link } from '@/i18n/navigation';
import { formatDay, formatPlainDate } from '@/lib/dates';
import { formatAmount, formatMoney, sumAmounts } from '@/lib/money';
import { cn } from '@/lib/utils';
import { monthName, planHref } from '../plan';
import {
  addMonths,
  discountedFees,
  groupByMonth,
  type MonthGroup,
  monthOf,
  chargedPrice,
} from '../student';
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
import { Amount, feeName } from './bits';
import { EndDiscountDialog, IndividualDiscountDialog } from './DiscountDialogs';
import { Empty, Note } from './FeePlanView';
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
  actions: StudentFeeActions;
};

/**
 * Tab "Frais" of the student page (F-104 AC-14 to AC-21, AC-28, AC-29, AC-40;
 * docs/design/F-104-services-fee-plans, screen 3): totals, subscriptions, discounts and the
 * installments by month. Says nothing about payments (AC-17).
 */
export function StudentFeesView(props: Props) {
  const t = useTranslations('fees');
  const { data, student } = props;
  return (
    <div className="flex flex-col gap-5" data-testid="student-fees">
      {data.choices.length > 1 && (
        <nav aria-label={t('student.year')} className="flex flex-wrap gap-2">
          {data.choices.map((c) => (
            <Link
              key={c.id}
              href={`/students/${student.id}?tab=fees&enrollment=${c.id}`}
              prefetch={false}
              aria-current={c.id === data.chosenId ? 'page' : undefined}
              data-testid="fees-year"
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-sm',
                c.id === data.chosenId
                  ? 'border-brand-300 bg-brand-50 font-medium text-brand-600 dark:bg-brand-500/12 dark:text-brand-400'
                  : 'border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-300',
              )}
            >
              <bdi dir="ltr">{c.year}</bdi> · {c.establishment}
            </Link>
          ))}
        </nav>
      )}
      {data.failed ? (
        <p
          role="alert"
          data-testid="fees-error"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400"
        >
          {t('loadError')}
        </p>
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
  actions,
}: Props & { view: NonNullable<StudentFeesData['view']> }) {
  const t = useTranslations('fees');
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
  const groups = groupByMonth(fees.installments);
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

  const nextGroup =
    groups.find((g) => g.month === addMonths(now, 1)) ?? groups.find((g) => g.month === now);
  const lastGroup = groups.at(-1);
  const planLink = plan && planHref(feeRef);

  return (
    <>
      <DoneStatus message={saved ? t('saved') : null} />
      {state === 'PLAN_NOT_ACTIVE' && (
        <Empty testId="fees-draft" title={t('student.draftTitle')} text={t('student.draft')}>
          {canManage && (
            <Link href={planHref(feeRef)} className={buttonVariants({ className: 'h-11' })}>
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
              <Link
                href={planLink}
                className={buttonVariants({ variant: 'outline', className: 'h-11' })}
              >
                {t('student.addPrice')}
              </Link>
            )
          }
        >
          <span>
            <strong className="font-semibold">{t('student.missingTitle')}</strong>{' '}
            {t('student.missing')}
          </span>
        </WarningCallout>
      )}
      {ended && <Note testId="fees-ended">{t('student.ended')}</Note>}

      {charged && groups.length > 0 && (
        <dl className="grid gap-4 sm:grid-cols-2">
          <Stat label={t('student.total')} testId="fees-total">
            <Amount value={fees.total} />
          </Stat>
          {ended && lastGroup ? (
            <Stat label={t('student.lastDue')} testId="fees-month">
              <span className="first-letter:uppercase">{monthName(lastGroup.month, locale)}</span>
            </Stat>
          ) : (
            nextGroup && (
              <Stat
                label={t('student.inMonth', { month: monthName(nextGroup.month, locale, false) })}
                testId="fees-month"
              >
                <Amount value={nextGroup.total} />
              </Stat>
            )
          )}
        </dl>
      )}

      <div className={cn('grid items-start gap-5', charged && 'lg:grid-cols-2')}>
        <Card
          title={t('student.subscriptions')}
          testId="fees-subscriptions"
          actions={
            canSubscribe && (
              <Button
                variant="outline"
                className="max-md:h-11"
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
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {t('student.noSubscription')}
            </p>
          ) : (
            <ul className="divide-y divide-gray-200 dark:divide-gray-800">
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
                          <Badge color="warning" size="sm" data-testid="subscription-no-price">
                            {t('student.priceMissing')}
                          </Badge>
                        )}
                        {over && (
                          <Badge color="light" size="sm">
                            {t('student.over')}
                          </Badge>
                        )}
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
        </Card>

        {charged && plan && (
          <Card
            title={t('student.discount')}
            testId="fees-discounts"
            actions={
              canManage &&
              !ended &&
              fees.installments.length > 0 && (
                <Button
                  variant="outline"
                  className="max-md:h-11"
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
              <p className="text-sm text-gray-600 dark:text-gray-400">{t('student.noDiscount')}</p>
            ) : (
              <>
                <ul className="divide-y divide-gray-200 dark:divide-gray-800">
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
                        badges={
                          over && (
                            <Badge color="light" size="sm">
                              {t('student.over')}
                            </Badge>
                          )
                        }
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
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {t('student.automatic')}
                  </p>
                )}
              </>
            )}
          </Card>
        )}
      </div>

      {canManage && charged && !ended && fees.firstMonth && typeof fees.version === 'number' && (
        <p className="flex flex-wrap items-center gap-x-2 text-sm" data-testid="fees-first-month">
          {t('student.firstMonth')} :
          <strong className="font-semibold">{monthName(fees.firstMonth, locale)}</strong>
          <LineButton
            label={t('edit')}
            name={`${t('edit')} : ${t('student.firstMonth')}`}
            disabled={!hydrated}
            onClick={() => open({ kind: 'first' })}
            testId="first-month-edit"
          />
        </p>
      )}

      {charged && (
        <Installments
          groups={groups}
          now={now}
          year={fees.academicYearLabel}
          total={fees.total}
          canCorrect={view.canCorrect}
          typeName={typeName}
          disabled={!hydrated}
          onCorrect={(id) => open({ kind: 'correct', id })}
        />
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

function Stat({ label, testId, children }: { label: string; testId: string; children: ReactNode }) {
  return (
    <div className="flex flex-col rounded-2xl border border-gray-200 bg-white px-5 py-4 shadow-theme-xs dark:border-gray-800 dark:bg-white/3">
      <dt className="text-sm text-gray-600 dark:text-gray-400">{label}</dt>
      <dd className="text-2xl font-semibold text-gray-800 dark:text-white/90" data-testid={testId}>
        {children}
      </dd>
    </div>
  );
}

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
      <div className="min-w-0 text-sm text-gray-600 dark:text-gray-400">
        <span className="flex flex-wrap items-center gap-2 font-medium text-gray-800 dark:text-white/90">
          <span>{title}</span>
          {badges}
        </span>
        {children}
      </div>
      {action}
    </li>
  );
}

function LineButton({
  label,
  name,
  disabled,
  onClick,
  testId,
}: {
  label: string;
  /** For screen readers: the same word is on several lines. */
  name: string;
  disabled: boolean;
  onClick: () => void;
  testId: string;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="shrink-0 text-brand-600 max-md:h-11 dark:text-brand-400"
      aria-label={name}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
    >
      {label}
    </Button>
  );
}

// ------------------------------------------------------------------ installments (AC-16)

type InstallmentsProps = {
  groups: MonthGroup[];
  now: string;
  canCorrect: boolean;
  typeName: (type: DiscountType, rank?: number | null) => string;
  disabled: boolean;
  onCorrect: (id: string) => void;
};

/** One line per month; the current one is open and the past ones are together (design v2, 6). */
function Installments({
  year,
  total,
  ...props
}: InstallmentsProps & { year: string; total: string }) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const past = props.groups.filter((g) => g.month < props.now);
  const rest = props.groups.filter((g) => g.month >= props.now);
  return (
    <section
      data-testid="fees-installments"
      className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-xs dark:border-gray-800 dark:bg-white/3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5">
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
          {t('student.installments')} <bdi dir="ltr">{year}</bdi>
        </h2>
        {props.groups.length > 0 && (
          <span className="text-sm text-gray-600 dark:text-gray-400">{t('student.openMonth')}</span>
        )}
      </div>
      {props.groups.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-gray-600 sm:px-5 dark:text-gray-400">
          {t('student.none')}
        </p>
      ) : (
        <>
          {past.length > 0 && (
            <details className={detailsClass} data-testid="fees-past">
              <Summary
                title={t('student.past')}
                text={
                  past.length > 1
                    ? t('range', {
                        from: monthName(past[0].month, locale, false),
                        to: monthName(past.at(-1)!.month, locale, false),
                      })
                    : monthName(past[0].month, locale, false)
                }
                total={sumAmounts(past.map((g) => g.total))}
              />
              <div className="border-t border-gray-200 ps-3 dark:border-gray-800">
                {past.map((g) => (
                  <Month key={g.month} group={g} {...props} />
                ))}
              </div>
            </details>
          )}
          {rest.map((g) => (
            <Month key={g.month} group={g} {...props} />
          ))}
          <p className="flex flex-wrap justify-between gap-2 border-t border-gray-200 bg-gray-50 px-4 py-3.5 font-semibold text-gray-800 sm:px-5 dark:border-gray-800 dark:bg-white/3 dark:text-white/90">
            <span>{t('student.total')}</span>
            <span>{formatMoney(total, locale)}</span>
          </p>
        </>
      )}
    </section>
  );
}

const detailsClass = 'group/d border-t border-gray-200 dark:border-gray-800';

function Summary({
  title,
  badge,
  text,
  total,
}: {
  title: string;
  badge?: ReactNode;
  text?: string | null;
  total: string;
}) {
  return (
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm outline-none focus-visible:shadow-focus-ring sm:px-5 [&::-webkit-details-marker]:hidden">
      <ChevronDownIcon
        aria-hidden
        className="size-4 shrink-0 text-gray-500 transition-transform [details[open]>summary>&]:rotate-180"
      />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 font-semibold text-gray-800 dark:text-white/90">
          <span className="first-letter:uppercase">{title}</span>
          {badge}
        </span>
        {text && <span className="text-gray-600 dark:text-gray-400">{text}</span>}
      </span>
      <strong className="font-semibold text-gray-800 dark:text-white/90">
        <Amount value={total} />
      </strong>
    </summary>
  );
}

function Month({
  group,
  now,
  canCorrect,
  typeName,
  disabled,
  onCorrect,
}: InstallmentsProps & { group: MonthGroup }) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const due = (date: string) => t('student.dueBefore', { date: formatPlainDate(date, locale) });
  return (
    <details
      className={detailsClass}
      open={group.month === now || undefined}
      data-testid="fees-month-row"
      data-month={group.month}
    >
      <Summary
        title={monthName(group.month, locale)}
        badge={
          group.month > now && (
            <Badge color="light" size="sm">
              {t('student.upcoming')}
            </Badge>
          )
        }
        text={group.dueDate && due(group.dueDate)}
        total={group.total}
      />
      <ul className="divide-y divide-gray-200 border-t border-gray-200 px-4 sm:px-5 dark:divide-gray-800 dark:border-gray-800">
        {group.items.map((i) => {
          const name = feeName({ nameFr: i.feeNameFr, nameAr: i.feeNameAr }, locale);
          const [latest] = i.corrections;
          return (
            <li
              key={i.id}
              className="flex items-center gap-3 py-2.5 text-sm"
              data-testid="installment"
            >
              <span className="min-w-0 flex-1 text-gray-800 dark:text-white/90">
                {name}
                <span className="block text-gray-600 dark:text-gray-400">
                  {latest ? (
                    <>
                      {t('student.corrected', {
                        amount: `\u2066${formatAmount(i.corrections.at(-1)!.before)}\u2069`,
                      })}
                      <span className="block">
                        <bdi>{t('student.correctedWhy', { reason: latest.reason })}</bdi>
                        {latest.correctedBy && (
                          <>
                            {' · '}
                            {t('student.correctedBy', {
                              name: latest.correctedBy,
                              date: `\u2066${formatDay(latest.correctedAt)}\u2069`,
                            })}
                          </>
                        )}
                      </span>
                    </>
                  ) : i.discount ? (
                    <>
                      <bdi dir="ltr">
                        {formatAmount(i.listAmount)} −{' '}
                        {i.discount.rate
                          ? `${i.discount.rate.replace('.', ',')} %`
                          : formatAmount(i.discount.amount)}
                      </bdi>{' '}
                      ({typeName(i.discount.type)})
                    </>
                  ) : (
                    t('student.listPrice')
                  )}
                </span>
                {!group.dueDate && (
                  <span className="block text-gray-600 dark:text-gray-400">{due(i.dueDate)}</span>
                )}
              </span>
              <Amount value={i.amount} />
              {canCorrect && i.allowedActions.includes('CORRECT') && (
                <LineButton
                  label={t('student.correct')}
                  name={t('student.correctNamed', {
                    fee: name,
                    month: monthName(monthOf(i), locale),
                  })}
                  disabled={disabled}
                  onClick={() => onCorrect(i.id)}
                  testId="installment-correct"
                />
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
