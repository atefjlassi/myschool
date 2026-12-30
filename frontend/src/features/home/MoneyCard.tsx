import { ChevronRightIcon, CircleAlertIcon, LandmarkIcon, type LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Notice } from '@/components/Notice';
import { SectionCard } from '@/components/SectionCard';
import { chequeParams, gridParams, lateParams } from '@/features/payments/links';
import type { HomeMoney } from '@/features/payments/tracking/data';
import { pageHref } from '@/features/students/components/ListPager';
import { establishmentName } from '@/features/students/names';
import { Link } from '@/i18n/navigation';
import { formatMoney, isZero } from '@/lib/money';
import { cn } from '@/lib/utils';

/** For the width of a bar only: amounts themselves are never numbers. */
const share = (part: string, whole: string) =>
  isZero(whole) ? 0 : (Number(part) / Number(whole)) * 100;

const PARTS = [
  { key: 'paid', text: 'paid', bar: 'bg-success' },
  { key: 'covered', text: 'covered', bar: 'bg-success/40' },
  { key: 'late', text: 'lateYear', bar: 'bg-destructive' },
  { key: 'toCome', text: 'toCome', bar: 'bg-muted-foreground/30' },
] as const;

/**
 * Money of one school on the home page (F-106 AC-32 to AC-34): amounts and the year in four parts for the
 * OWNER, two numbers without amounts for the others. Each number opens the list it counts.
 */
export function MoneyCard({
  money: { establishment, overview, totals },
  named,
}: {
  money: HomeMoney;
  /** Several schools: each card says which one. */
  named: boolean;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  const id = establishment.id;
  const title = named
    ? t('home.titleOf', { school: `\u2068${establishmentName(establishment, locale)}\u2069` })
    : t('home.title');
  const toDeposit = overview?.cheques.find((c) => c.group === 'TO_DEPOSIT')?.count ?? 0;
  const amount = totals?.cheques.find((c) => c.group === 'TO_DEPOSIT')?.total;
  const year = totals?.year;
  return (
    <SectionCard
      title={title}
      testId="home-money"
      actions={
        <Link
          href={pageHref('/payments', gridParams(id, {}), 0)}
          prefetch={false}
          className="text-sm text-link"
          data-testid="home-money-grid"
        >
          {t('home.grid')}
        </Link>
      }
    >
      {!overview ? (
        <Notice tone="destructive" role="alert" testId="home-money-error">
          {t('home.failed')}
        </Notice>
      ) : (
        <>
          {!(overview.charged && overview.yearCharged) && (
            <Notice role="note" testId="home-money-off">
              {overview.charged ? t('empty.planYear') : t('home.planOff')}
            </Notice>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {/* Not known while no price is active: never "nobody is late" (AC-35). */}
            {overview.charged && (
              <Figure
                href={pageHref('/payments', lateParams(id, {}), 0)}
                icon={CircleAlertIcon}
                alarm={overview.lateFamilies > 0}
                value={totals ? formatMoney(totals.late, locale) : String(overview.lateFamilies)}
                label={
                  totals
                    ? t('home.late', { n: overview.lateFamilies })
                    : t('home.lateCount', { n: overview.lateFamilies })
                }
                testId="home-late"
              />
            )}
            <Figure
              href={pageHref('/payments', chequeParams(id, {}), 0)}
              icon={LandmarkIcon}
              value={amount ? formatMoney(amount, locale) : String(toDeposit)}
              label={
                amount
                  ? t('home.deposit', { n: toDeposit })
                  : t('home.depositCount', { n: toDeposit })
              }
              testId="home-deposit"
            />
          </div>
          {totals && year && !isZero(year.charged) && (
            <div className="flex flex-col gap-2" data-testid="home-year">
              <p className="flex flex-wrap justify-between gap-x-4">
                <span className="font-medium">
                  {t('home.year', { year: `\u2066${year.academicYearLabel}\u2069` })}
                </span>
                <span className="text-muted-foreground">
                  {t('home.charged', { amount: formatMoney(year.charged, locale) })}
                </span>
              </p>
              <div aria-hidden className="flex h-3 gap-0.5 overflow-hidden rounded-full">
                {PARTS.map(({ key, bar }) => (
                  <span
                    key={key}
                    className={cn('h-full', bar)}
                    style={{ width: `${share(year[key], year.charged)}%` }}
                  />
                ))}
              </div>
              <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-4">
                {PARTS.map(({ key, text, bar }) => (
                  <li key={key} className="flex flex-wrap items-baseline gap-x-2">
                    <span aria-hidden className={cn('size-2.5 rounded-full', bar)} />
                    <span className="text-sm text-muted-foreground">{t(`home.${text}`)}</span>
                    <span className="ms-auto font-medium xl:ms-0" data-testid={`home-year-${key}`}>
                      {formatMoney(year[key], locale)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {totals && !isZero(totals.lateOfEarlierYears) && (
            <p className="text-sm text-muted-foreground" data-testid="home-earlier">
              {t('home.earlier', { amount: formatMoney(totals.lateOfEarlierYears, locale) })}
            </p>
          )}
        </>
      )}
    </SectionCard>
  );
}

function Figure({
  href,
  icon: Icon,
  value,
  label,
  alarm = false,
  testId,
}: {
  href: string;
  icon: LucideIcon;
  value: string;
  label: string;
  alarm?: boolean;
  testId: string;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      className="flex items-center gap-3 rounded-lg border p-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
      data-testid={testId}
    >
      <Icon
        aria-hidden
        className={cn('size-6 shrink-0', alarm ? 'text-destructive' : 'text-muted-foreground')}
      />
      <span className="min-w-0 flex-1">
        <strong
          className={cn('block text-xl font-semibold tabular-nums', alarm && 'text-destructive')}
        >
          {value}
        </strong>
        <span className="text-sm text-muted-foreground">{label}</span>
      </span>
      <ChevronRightIcon
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
      />
    </Link>
  );
}
