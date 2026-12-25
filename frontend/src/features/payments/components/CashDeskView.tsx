'use client';

import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Amount } from '@/features/fees/components/bits';
import { Note } from '@/features/fees/components/FeePlanView';
import { Card } from '@/features/students/components/bits';
import { pageHref } from '@/features/students/components/ListPager';
import { Link, useRouter } from '@/i18n/navigation';
import { addDays, todayInTunis } from '@/lib/dates';
import { formatDifference, formatMoney } from '@/lib/money';
import { cn } from '@/lib/utils';
import { dayText, timeText } from '../format';
import { paymentHref, paymentsParams } from '../links';
import { type CashDesk, METHODS } from '../types';
import { Centered, LoadError, panel, ReceiptNumber, useFamilyText, useStaffName } from './bits';
import { DayField } from './DayField';

/**
 * "Caisse du jour" (F-105 screen 7, AC-53 to AC-56): what was recorded on one day, read-only. Every
 * amount comes from the server. A SECRETARY gets their own payments, and never a refund.
 */
export function CashDeskView({
  establishmentId,
  desk,
  day,
  today,
}: {
  establishmentId: string;
  /** `null`: failed to load. */
  desk: CashDesk | null;
  day: string;
  today: string;
}) {
  const t = useTranslations('payments');
  const router = useRouter();
  const hrefOf = (d: string) =>
    pageHref(
      '/payments',
      paymentsParams(establishmentId, 'desk', {}, d < today ? d : undefined),
      0,
    );
  const step = buttonVariants({ variant: 'outline', className: 'h-11' });
  return (
    <div className="flex flex-col gap-4" data-testid="cash-desk">
      <div className="flex flex-wrap items-center gap-2.5">
        <Label htmlFor="desk-day">{t('desk.day')}</Label>
        <DayField
          id="desk-day"
          day={day}
          max={today}
          onDay={(next) => router.replace(hrefOf(next))}
          className="w-44"
        />
        <Link href={hrefOf(addDays(day, -1))} prefetch={false} className={step}>
          <ChevronLeftIcon className="rtl:rotate-180" />
          {t('desk.previous')}
        </Link>
        {day < today && (
          <Link href={hrefOf(addDays(day, 1))} prefetch={false} className={step}>
            {t('desk.next')}
            <ChevronRightIcon className="rtl:rotate-180" />
          </Link>
        )}
      </div>
      {!desk ? (
        <div className={panel}>
          <LoadError href={hrefOf(day)} testId="desk-error" />
        </div>
      ) : (
        <>
          {desk.ownOnly && <Note testId="desk-own">{t('desk.own')}</Note>}
          {desk.payments.length === 0 && desk.movements.length === 0 ? (
            <div className={panel}>
              <Centered title={t('desk.emptyTitle')} testId="desk-empty">
                <p className="text-gray-600 dark:text-gray-400">
                  {desk.ownOnly ? t('desk.emptyOwn') : t('desk.empty')}
                </p>
              </Centered>
            </div>
          ) : (
            <Day establishmentId={establishmentId} desk={desk} />
          )}
        </>
      )}
    </div>
  );
}

function Day({ establishmentId, desk }: { establishmentId: string; desk: CashDesk }) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const familyText = useFamilyText();
  const staffName = useStaffName();
  const { cash } = desk;
  const amountOf = (amounts: CashDesk['totals'], method: string) =>
    amounts.find((a) => a.method === method)?.amount;
  const cell = 'px-3.5 py-2.5 text-end';
  const rowHead =
    'sticky inset-s-0 bg-white px-3.5 py-2.5 text-start font-medium text-gray-800 dark:bg-gray-900 dark:text-white/90';
  const linkOf = (paymentId: string) => paymentHref({ establishmentId, paymentId });
  const linkClass =
    'inline-flex items-center font-medium text-brand-600 hover:underline max-md:min-h-11 dark:text-brand-400';
  return (
    <>
      <section className={cn(panel, 'flex flex-wrap items-center justify-between gap-4 p-5')}>
        <div>
          <span className="text-gray-600 dark:text-gray-400">{t('desk.net')}</span>
          <strong
            className="block text-[28px] leading-9.5 font-semibold text-gray-800 dark:text-white/90"
            data-testid="desk-net"
          >
            {formatMoney(cash.net, locale)}
          </strong>
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-4 text-gray-600 dark:text-gray-400">
          <dt>{t('desk.received')}</dt>
          <dd className="text-end" data-testid="desk-received">
            <Amount value={cash.received} />
          </dd>
          {cash.refunded != null && (
            <>
              <dt>{t('desk.less', { label: t('desk.refunded') })}</dt>
              <dd className="text-end" data-testid="desk-refunded">
                <Amount value={cash.refunded} />
              </dd>
            </>
          )}
          <dt>{t('desk.less', { label: t('desk.cancelled') })}</dt>
          <dd className="text-end" data-testid="desk-cancelled">
            <Amount value={cash.cancelled} />
          </dd>
        </dl>
      </section>

      <section className={cn(panel, 'overflow-hidden')}>
        <h2
          id="desk-by-person"
          className="px-5 py-3.5 text-base font-semibold text-gray-800 dark:text-white/90"
        >
          {t('desk.byPerson')}
        </h2>
        {desk.people.length === 0 ? (
          <p className="px-5 pb-5 text-gray-600 dark:text-gray-400">{t('desk.none')}</p>
        ) : (
          <div
            className="overflow-x-auto outline-none focus-visible:shadow-focus-ring"
            tabIndex={0}
            role="region"
            aria-labelledby="desk-by-person"
          >
            <table className="w-full min-w-150 text-sm" data-testid="desk-people">
              <thead className="border-y border-gray-200 bg-gray-50 text-xs text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
                <tr>
                  <th
                    scope="col"
                    className="sticky inset-s-0 bg-gray-50 px-3.5 py-2.5 text-start font-medium dark:bg-gray-900"
                  >
                    {t('desk.person')}
                  </th>
                  {METHODS.map((m) => (
                    <th key={m} scope="col" className={cn(cell, 'font-medium')}>
                      {t(`method.${m}`)}
                    </th>
                  ))}
                  <th scope="col" className={cn(cell, 'font-medium')}>
                    {t('desk.total')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
                {desk.people.map((p) => (
                  <tr key={p.person.userId}>
                    <th scope="row" className={rowHead}>
                      {staffName(p.person)}
                    </th>
                    {METHODS.map((m) => {
                      const amount = amountOf(p.amounts, m);
                      return (
                        <td key={m} className={cell}>
                          {amount ? <Amount value={amount} /> : '–'}
                        </td>
                      );
                    })}
                    <td className={cn(cell, 'font-semibold')}>
                      <Amount value={p.total} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-gray-200 font-semibold dark:border-gray-800">
                <tr data-testid="desk-totals">
                  <th scope="row" className={cn(rowHead, 'font-semibold')}>
                    {t('desk.total')}
                  </th>
                  {METHODS.map((m) => (
                    <td key={m} className={cell}>
                      <Amount value={amountOf(desk.totals, m) ?? '0.000'} />
                    </td>
                  ))}
                  <td className={cell}>
                    <Amount value={desk.total} />
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title={t('desk.recorded', { count: desk.payments.length })} testId="desk-payments">
          {desk.payments.length === 0 ? (
            <p className="text-gray-600 dark:text-gray-400">{t('desk.noMovement')}</p>
          ) : (
            <ul className="divide-y divide-gray-200 text-sm dark:divide-gray-800">
              {desk.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <Link href={linkOf(p.id)} prefetch={false} className={linkClass}>
                        {familyText(p.family)}
                      </Link>
                      {p.cancelledAt && (
                        <Badge color="error" size="sm">
                          {t('desk.cancelledOn', {
                            date: dayText(todayInTunis(new Date(p.cancelledAt))),
                          })}
                        </Badge>
                      )}
                    </span>
                    <span className="block meta-line">
                      {timeText(p.recordedAt)} · <ReceiptNumber receipt={p.receipt} /> ·{' '}
                      {staffName(p.recordedBy)}
                    </span>
                    {p.paymentDate !== desk.day && (
                      <span className="block meta-line" data-testid="desk-other-date">
                        {t('desk.paymentDate', { date: dayText(p.paymentDate) })}
                      </span>
                    )}
                  </div>
                  <strong className="font-semibold text-gray-800 dark:text-white/90">
                    <Amount value={p.total} />
                  </strong>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card
          title={desk.ownOnly ? t('desk.movementsOwn') : t('desk.movements')}
          testId="desk-movements"
        >
          {desk.movements.length === 0 ? (
            <p className="text-gray-600 dark:text-gray-400">{t('desk.noMovement')}</p>
          ) : (
            <ul className="divide-y divide-gray-200 text-sm dark:divide-gray-800">
              {desk.movements.map((m, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <span className="block">
                      <strong className="font-medium text-gray-800 dark:text-white/90">
                        {t(`desk.type.${m.type}`)}
                      </strong>{' '}
                      ·{' '}
                      <Link href={linkOf(m.paymentId)} prefetch={false} className={linkClass}>
                        {familyText(m.family)}
                      </Link>
                    </span>
                    <span className="block meta-line">
                      {[
                        m.paymentRecordedAt &&
                          t('desk.recordedOn', {
                            date: dayText(todayInTunis(new Date(m.paymentRecordedAt))),
                          }),
                        m.method && t(`method.${m.method}`),
                        m.type === 'PAYMENT_CANCELLED'
                          ? t('desk.cancelledBy', { name: staffName(m.by) })
                          : staffName(m.by),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                  <strong className="font-semibold whitespace-nowrap text-gray-800 dark:text-white/90">
                    {m.amount.startsWith('-') ? (
                      <Amount value={m.amount} />
                    ) : (
                      formatDifference(m.amount, locale)
                    )}
                  </strong>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
