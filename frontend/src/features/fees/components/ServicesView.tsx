'use client';

import { PlusIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { FieldText } from '@/components/FieldText';
import { PageTitle } from '@/components/PageTitle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useHydrated } from '@/components/use-hydrated';
import type { ClassOverviewLevel } from '@/features/enrollment/types';
import { DoneStatus, PersonName } from '@/features/students/components/bits';
import { ListCard } from '@/features/students/components/ListTabs';
import { displayName } from '@/features/students/names';
import { Link } from '@/i18n/navigation';
import { todayInTunis } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { cn } from '@/lib/utils';
import { monthName } from '../plan';
import { chargedPrice } from '../student';
import type { cancelSubscription, endSubscription, subscribe } from '../student-actions';
import type { FeePlan, ServiceRef, Subscription } from '../types';
import { feeName } from './bits';
import { Empty } from './FeePlanView';
import { SubscribeManyDialog } from './SubscribeManyDialog';
import { EndSubscriptionDialog } from './SubscriptionDialogs';

export type ServicesPageData = {
  services: ServiceRef[];
  service: ServiceRef | null;
  plan: FeePlan | null;
  levels: ClassOverviewLevel[];
  /** Months of the school year. */
  months: string[];
  isCurrentYear: boolean;
  subscriptions: Subscription[];
  canSubscribe: boolean;
  /** OWNER and DIRECTOR: past months too. */
  canManage: boolean;
};

const NO_CLASS = '-';

/** Accents and case do not matter in the search. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * "Services" (F-104 AC-21, AC-22; screen 5): the subscribers of the canteen, the transport… with a
 * search and a class filter, several students added at once, and "Arrêter".
 */
export function ServicesView({
  tenantId,
  planRef,
  data,
  filters,
  actions,
}: {
  tenantId: string;
  /** `null`: no establishment or school year yet. */
  planRef: { establishmentId: string; academicYearId: string } | null;
  data: ServicesPageData | null;
  /** Establishment and school year. */
  filters?: ReactNode;
  actions: {
    subscribe: typeof subscribe;
    end: typeof endSubscription;
    cancel: typeof cancelSubscription;
  };
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const hydrated = useHydrated();
  const [adding, setAdding] = useState(false);
  const [endingId, setEndingId] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [q, setQ] = useState('');
  const [className, setClassName] = useState('');
  const service = data?.service ?? null;
  const now = todayInTunis().slice(0, 7);
  const all = data?.subscriptions ?? [];
  const classes = [...new Set(all.map((s) => s.student.className ?? NO_CLASS))].sort((a, b) =>
    a.localeCompare(b, 'fr', { numeric: true }),
  );
  const query = plain(q.trim());
  const shown = all.filter(({ student: s }) => {
    const text = [
      s.lastNameFr,
      s.firstNameFr,
      s.lastNameAr,
      s.firstNameAr,
      s.lastNameFr,
      s.matricule,
    ];
    return (
      (!query || plain(text.filter(Boolean).join(' ')).includes(query)) &&
      (!className || (s.className ?? NO_CLASS) === className)
    );
  });
  const ending = all.find((s) => s.id === endingId);
  const done = () => {
    setAdding(false);
    setEndingId(null);
    setSaved(true);
  };
  const addButton = data?.canSubscribe && service && (
    <Button
      className="h-11 max-sm:w-full"
      disabled={!hydrated}
      onClick={() => {
        setSaved(false);
        setAdding(true);
      }}
      data-testid="service-add-students"
    >
      <PlusIcon />
      {t('service.addMany')}
    </Button>
  );

  return (
    <div className="flex flex-col gap-5" data-testid="services-page">
      <div className="flex flex-wrap items-center justify-between gap-3 page-banner">
        <div>
          <PageTitle testId="services-title">
            {service ? feeName(service, locale) : t('service.title')}
          </PageTitle>
          {service && data && (
            <p className="text-sm text-gray-600 dark:text-gray-400" data-testid="service-summary">
              <ServicePrice service={service} data={data} month={now} />
              {data.isCurrentYear && (
                <> · {t('service.month', { n: all.filter((s) => s.current).length })}</>
              )}
            </p>
          )}
        </div>
        {all.length > 0 && addButton}
      </div>
      {filters}
      <DoneStatus message={saved ? t('saved') : null} />

      {!data || !planRef ? (
        <Empty testId="services-no-year" title={t('service.noYear')} />
      ) : !service ? (
        <Empty
          testId="services-none"
          title={t('service.noService')}
          text={t('service.noServiceHelp')}
        />
      ) : (
        <>
          <nav
            aria-label={t('service.list')}
            className="border-b border-gray-200 dark:border-gray-800"
          >
            <ul className="flex gap-1 overflow-x-auto">
              {data.services.map((s) => (
                <li key={s.id}>
                  <Link
                    href={`/services?establishment=${planRef.establishmentId}&year=${planRef.academicYearId}&service=${s.id}`}
                    prefetch={false}
                    aria-current={s.id === service.id ? 'page' : undefined}
                    data-testid="service-tab"
                    className={cn(
                      'flex min-h-11 items-center border-b-2 px-3 text-sm whitespace-nowrap',
                      s.id === service.id
                        ? 'border-brand-500 font-semibold text-brand-600 dark:text-brand-400'
                        : 'border-transparent text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200',
                    )}
                  >
                    {feeName(s, locale)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {all.length === 0 ? (
            <Empty testId="service-empty" title={t('service.empty')}>
              {addButton}
            </Empty>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
                <FieldText
                  id="service-search"
                  type="search"
                  dir="auto"
                  autoComplete="off"
                  label={t('service.search')}
                  value={q}
                  disabled={!hydrated}
                  onValueChange={setQ}
                  data-testid="service-search"
                />
                <FieldSelect
                  id="service-class"
                  label={t('service.class')}
                  value={className}
                  disabled={!hydrated}
                  onValueChange={setClassName}
                  placeholder={t('service.all')}
                  options={classes.map((c) => ({
                    value: c,
                    label: c === NO_CLASS ? t('service.noClass') : `\u2066${c}\u2069`,
                  }))}
                  data-testid="service-class"
                />
              </div>
              <ListCard>
                {shown.length === 0 ? (
                  <p
                    role="status"
                    className="p-4 text-sm text-gray-600 dark:text-gray-400"
                    data-testid="service-no-match"
                  >
                    {t('service.noMatch')}
                  </p>
                ) : (
                  <Table data-testid="service-table">
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('service.student')}</TableHead>
                        <TableHead className="hidden sm:table-cell">{t('service.class')}</TableHead>
                        <TableHead className="hidden sm:table-cell">{t('service.from')}</TableHead>
                        <TableHead className="hidden sm:table-cell">{t('service.to')}</TableHead>
                        <TableHead>
                          <span className="sr-only">{t('service.actions')}</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shown.map((s) => (
                        <SubscriberRow
                          key={s.id}
                          subscription={s}
                          href={`/student-fees/${planRef.establishmentId}/${planRef.academicYearId}/${s.student.id}`}
                          now={now}
                          disabled={!hydrated}
                          onEnd={
                            s.canEnd && data.canSubscribe
                              ? () => {
                                  setSaved(false);
                                  setEndingId(s.id);
                                }
                              : undefined
                          }
                        />
                      ))}
                    </TableBody>
                  </Table>
                )}
              </ListCard>
            </>
          )}

          {adding && (
            <SubscribeManyDialog
              tenantId={tenantId}
              planRef={planRef}
              service={service}
              levels={data.levels}
              months={data.months}
              isCurrentYear={data.isCurrentYear}
              canManage={data.canManage}
              subscriptions={all}
              action={actions.subscribe}
              onClose={() => setAdding(false)}
              onDone={done}
            />
          )}
          {ending && (
            <EndSubscriptionDialog
              tenantId={tenantId}
              feeRef={{ ...planRef, studentId: ending.student.id }}
              subscription={ending}
              serviceName={feeName(service, locale)}
              studentName={displayName(ending.student, locale, 'natural').text}
              months={data.months}
              canManage={data.canManage}
              end={actions.end}
              cancel={actions.cancel}
              onClose={() => setEndingId(null)}
              onDone={done}
            />
          )}
        </>
      )}
    </div>
  );
}

/** "90,000 DT par mois", or the range when the levels do not pay the same. */
function ServicePrice({
  service,
  data,
  month,
}: {
  service: ServiceRef;
  data: ServicesPageData;
  month: string;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const fee = data.plan?.fees.find((f) => f.schoolServiceId === service.id);
  const prices = data.levels
    .flatMap((l) => (fee ? [chargedPrice(fee, l.level.id, month)] : []))
    .filter((p) => p !== null)
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  if (!fee || prices.length === 0) return t('service.noPrice');
  const [low, high] = [prices[0], prices.at(-1)!];
  return (
    <>
      {low === high
        ? formatMoney(low, locale)
        : t('service.priceRange', {
            low: formatMoney(low, locale),
            high: formatMoney(high, locale),
          })}{' '}
      {t(`per.${fee.rhythm}`)}
    </>
  );
}

function SubscriberRow({
  subscription: s,
  href,
  now,
  disabled,
  onEnd,
}: {
  subscription: Subscription;
  /** The fees, also when the student has moved to another school since. */
  href: string;
  now: string;
  disabled: boolean;
  onEnd?: () => void;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const from = monthName(s.fromMonth, locale);
  const to = s.toMonth ? monthName(s.toMonth, locale) : t('toEnd');
  const over = !!s.toMonth && s.toMonth < now;
  const badges = (
    <>
      {over && (
        <Badge color="light" size="sm">
          {t('student.over')}
        </Badge>
      )}
      {s.priceMissing && (
        <Badge color="warning" size="sm">
          {t('student.priceMissing')}
        </Badge>
      )}
    </>
  );
  return (
    <TableRow data-testid="subscriber">
      <TableCell className="whitespace-normal">
        <Link
          href={href}
          prefetch={false}
          className="font-medium text-gray-800 hover:text-brand-600 dark:text-white/90"
        >
          <PersonName names={s.student} context="table" />
        </Link>
        <span className="block text-sm text-gray-600 sm:hidden dark:text-gray-400">
          {s.student.className && (
            <>
              <bdi dir="ltr">{s.student.className}</bdi> ·{' '}
            </>
          )}
          {t('range', { from, to })} {badges}
        </span>
      </TableCell>
      <TableCell className="hidden sm:table-cell">
        {s.student.className ? (
          <bdi dir="ltr">{s.student.className}</bdi>
        ) : (
          <span className="text-gray-600 dark:text-gray-400">{t('service.noClass')}</span>
        )}
      </TableCell>
      <TableCell className="hidden sm:table-cell">{from}</TableCell>
      <TableCell className="hidden sm:table-cell">
        <span className="flex flex-wrap items-center gap-2">
          {to} {badges}
        </span>
      </TableCell>
      <TableCell className="text-end">
        {onEnd && (
          <Button
            variant="ghost"
            size="sm"
            className="text-brand-600 max-md:h-11 dark:text-brand-400"
            disabled={disabled}
            aria-label={t('student.endNamed', { name: displayName(s.student, locale).text })}
            onClick={onEnd}
            data-testid="subscriber-end"
          >
            {t('student.end')}
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}
