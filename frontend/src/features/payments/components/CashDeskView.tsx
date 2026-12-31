'use client';

import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Section } from '@/components/Section';
import { TableFrame } from '@/components/TableFrame';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Amount } from '@/features/fees/components/bits';
import { Note } from '@/features/fees/components/FeePlanView';
import { pageHref } from '@/features/students/components/ListPager';
import { Link, useRouter } from '@/i18n/navigation';
import { addDays, todayInTunis } from '@/lib/dates';
import { formatDifference, formatMoney } from '@/lib/money';
import { dayText, timeText } from '../format';
import { paymentHref, paymentsParams } from '../links';
import { type CashDesk, METHODS } from '../types';
import { Centered, LoadError, ReceiptNumber, useFamilyText, useStaffName } from './bits';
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
  const step = buttonVariants({ variant: 'outline' });
  return (
    <div className="flex flex-col gap-6" data-testid="cash-desk">
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="desk-day">{t('desk.day')}</Label>
        <DayField
          id="desk-day"
          day={day}
          max={today}
          onDay={(next) => router.replace(hrefOf(next))}
          className="w-44"
        />
        <Link href={hrefOf(addDays(day, -1))} prefetch={false} className={step}>
          <ChevronLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
          {t('desk.previous')}
        </Link>
        {day < today && (
          <Link href={hrefOf(addDays(day, 1))} prefetch={false} className={step}>
            {t('desk.next')}
            <ChevronRightIcon data-icon="inline-end" className="rtl:rotate-180" />
          </Link>
        )}
      </div>
      {!desk ? (
        <LoadError href={hrefOf(day)} testId="desk-error" />
      ) : (
        <>
          {desk.ownOnly && <Note testId="desk-own">{t('desk.own')}</Note>}
          {desk.payments.length === 0 && desk.movements.length === 0 ? (
            <Centered
              title={t('desk.emptyTitle')}
              description={desk.ownOnly ? t('desk.emptyOwn') : t('desk.empty')}
              testId="desk-empty"
            />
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
  const linkOf = (paymentId: string) => paymentHref({ establishmentId, paymentId });
  const linkClass = 'inline-flex items-center text-link max-md:min-h-11';
  const figures: Array<[string, string, string]> = [
    ['received', t('desk.received'), cash.received],
    ...(cash.refunded == null
      ? []
      : ([['refunded', t('desk.less', { label: t('desk.refunded') }), cash.refunded]] as Array<
          [string, string, string]
        >)),
    ['cancelled', t('desk.less', { label: t('desk.cancelled') }), cash.cancelled],
  ];
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <p>
          <span className="block text-muted-foreground">{t('desk.net')}</span>
          <strong
            className="block font-heading text-3xl leading-tight font-semibold tabular-nums"
            data-testid="desk-net"
          >
            {formatMoney(cash.net, locale)}
          </strong>
        </p>
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          {figures.map(([key, label, amount]) => (
            <div key={key}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-base font-medium" data-testid={`desk-${key}`}>
                <Amount value={amount} />
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <Section title={<span id="desk-by-person">{t('desk.byPerson')}</span>}>
        {desk.people.length === 0 ? (
          <p className="text-muted-foreground">{t('desk.none')}</p>
        ) : (
          // The frame scrolls instead of the table's own box: a keyboard can reach it.
          <TableFrame
            className="overflow-auto outline-none focus-visible:ring-3 focus-visible:ring-ring/50 *:data-[slot=table-container]:overflow-visible"
            tabIndex={0}
            role="region"
            aria-labelledby="desk-by-person"
          >
            <Table className="min-w-150" data-testid="desk-people">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="sticky inset-s-0 bg-background">
                    {t('desk.person')}
                  </TableHead>
                  {METHODS.map((m) => (
                    <TableHead key={m} scope="col" className="text-end">
                      {t(`method.${m}`)}
                    </TableHead>
                  ))}
                  <TableHead scope="col" className="text-end">
                    {t('desk.total')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {desk.people.map((p) => (
                  <TableRow key={p.person.userId}>
                    <TableHead
                      scope="row"
                      className="sticky inset-s-0 bg-background whitespace-normal"
                    >
                      {staffName(p.person)}
                    </TableHead>
                    {METHODS.map((m) => {
                      const amount = amountOf(p.amounts, m);
                      return (
                        <TableCell key={m} className="text-end">
                          {amount ? <Amount value={amount} /> : '–'}
                        </TableCell>
                      );
                    })}
                    <TableCell className="text-end font-medium">
                      <Amount value={p.total} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter className="bg-muted">
                <TableRow data-testid="desk-totals">
                  <TableHead scope="row" className="sticky inset-s-0 bg-muted">
                    {t('desk.total')}
                  </TableHead>
                  {METHODS.map((m) => (
                    <TableCell key={m} className="text-end">
                      <Amount value={amountOf(desk.totals, m) ?? '0.000'} />
                    </TableCell>
                  ))}
                  <TableCell className="text-end">
                    <Amount value={desk.total} />
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </TableFrame>
        )}
      </Section>

      <div className="grid items-start gap-x-14 gap-y-8 lg:grid-cols-2">
        <Section title={t('desk.recorded', { count: desk.payments.length })} testId="desk-payments">
          {desk.payments.length === 0 ? (
            <p className="text-muted-foreground">{t('desk.noMovement')}</p>
          ) : (
            <ul className="divide-y">
              {desk.payments.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <Link href={linkOf(p.id)} prefetch={false} className={linkClass}>
                        {familyText(p.family)}
                      </Link>
                      {p.cancelledAt && (
                        <Badge variant="destructive">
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
                  <strong className="font-medium">
                    <Amount value={p.total} />
                  </strong>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section
          title={desk.ownOnly ? t('desk.movementsOwn') : t('desk.movements')}
          testId="desk-movements"
        >
          {desk.movements.length === 0 ? (
            <p className="text-muted-foreground">{t('desk.noMovement')}</p>
          ) : (
            <ul className="divide-y">
              {desk.movements.map((m, i) => (
                <li
                  key={i}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <span className="block">
                      <strong className="font-medium">{t(`desk.type.${m.type}`)}</strong> ·{' '}
                      {m.fromOpeningBalance ? (
                        familyText(m.family)
                      ) : (
                        <Link href={linkOf(m.paymentId)} prefetch={false} className={linkClass}>
                          {familyText(m.family)}
                        </Link>
                      )}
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
                  <strong className="font-medium whitespace-nowrap">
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
        </Section>
      </div>
    </>
  );
}
