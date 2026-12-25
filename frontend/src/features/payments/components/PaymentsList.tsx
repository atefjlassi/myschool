'use client';

import { SearchIcon, SlidersHorizontalIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useHydrated } from '@/components/use-hydrated';
import { useBff } from '@/features/enrollment/use-bff';
import { Amount } from '@/features/fees/components/bits';
import { ClickableRow } from '@/features/students/components/ClickableRow';
import { ListPager, pageHref } from '@/features/students/components/ListPager';
import { ListCard } from '@/features/students/components/ListTabs';
import type { PageMetadata } from '@/features/students/types';
import { Link, useRouter } from '@/i18n/navigation';
import { todayInTunis } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { dayText, isolate } from '../format';
import { newPaymentHref, paymentHref, paymentsParams } from '../links';
import {
  METHODS,
  type MoneyPerson,
  type PaymentFilters,
  type PaymentListItem,
  type PaymentPage,
  type PaymentReversal,
  type PaymentReversalPage,
  STATUSES,
} from '../types';
import {
  Centered,
  LoadError,
  PaymentStatusBadge,
  ReceiptNumber,
  useFamilyText,
  useStaffName,
} from './bits';
import { DayField } from './DayField';

type Props = {
  establishmentId: string;
  filters: PaymentFilters;
  canRecord: boolean;
} & (
  | { kind: 'payments'; data: PaymentPage | null }
  | { kind: 'reversals'; data: PaymentReversalPage | null }
);

/**
 * Tabs "Paiements" and "Annulés et remboursements" (F-105 screen 1, AC-40). Filters live in the URL,
 * so Back returns to the same list. The search text does not: it is a name most of the time, so it
 * goes to `/bff/payments` in a POST.
 */
export function PaymentsList(props: Props) {
  const { kind, establishmentId, filters, canRecord } = props;
  const t = useTranslations('payments');
  const router = useRouter();
  const hydrated = useHydrated();
  const staffName = useStaffName();
  const [q, setQ] = useState('');
  const [searchPage, setSearchPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [unfolded, setUnfolded] = useState(false);
  const text = q.trim();
  const searching = text.length >= 2;

  const { page: urlPage, ...applied } = filters;
  const search = useBff<PaymentPage | PaymentReversalPage>(
    '/bff/payments',
    searching ? { kind, establishmentId, q: text, ...applied, page: searchPage } : null,
    { delay: 300, reloadKey: attempt },
  );
  const shown = searching ? search.data : props.data;
  const people: MoneyPerson[] = props.data?.people ?? search.data?.people ?? [];
  const active = Object.values(applied).filter(Boolean).length;
  const hrefOf = (f: Partial<PaymentFilters>, page = 0) =>
    pageHref('/payments', paymentsParams(establishmentId, kind, f), page);

  /** What was asked last: a second filter may come before the page of the first one. */
  const asked = useRef(filters);
  useEffect(() => {
    asked.current = filters;
  }, [filters]);
  const filter = (patch: Partial<PaymentFilters>) => {
    setSearchPage(0);
    asked.current = { ...asked.current, ...patch };
    router.replace(hrefOf(asked.current), { scroll: false });
  };
  const clear = () => {
    setQ('');
    filter({
      from: undefined,
      to: undefined,
      method: undefined,
      status: undefined,
      person: undefined,
    });
  };
  const failed = searching ? search.status === 'error' || search.status === 'expired' : !props.data;
  const nothingYet =
    kind === 'payments' && !searching && active === 0 && props.data?.page.totalElements === 0;

  if (nothingYet) {
    return (
      <ListCard>
        <Centered title={t('list.emptyTitle')} testId="payments-empty">
          <p className="text-gray-600 dark:text-gray-400">{t('list.empty')}</p>
          {canRecord && (
            <Link
              href={newPaymentHref(establishmentId)}
              prefetch={false}
              className={buttonVariants({ className: 'h-11' })}
            >
              {t('new')}
            </Link>
          )}
        </Centered>
      </ListCard>
    );
  }

  const date = (name: 'from' | 'to', label: string) => (
    <Filter id={`payments-${name}`} label={label}>
      <DayField
        id={`payments-${name}`}
        day={filters[name] ?? ''}
        onDay={(day) => filter({ [name]: day || undefined })}
      />
    </Filter>
  );
  const select = (
    name: 'method' | 'status' | 'person',
    label: string,
    options: Array<{ value: string; label: string }>,
  ) => (
    <Filter id={`payments-${name}`} label={label}>
      <NativeSelect
        id={`payments-${name}`}
        value={filters[name] ?? ''}
        disabled={!hydrated}
        onChange={(e) => filter({ [name]: e.target.value || undefined })}
        data-testid={`payments-${name}`}
      >
        <option value="">{t('list.all')}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
    </Filter>
  );

  return (
    <ListCard testId="payments-card">
      <div role="search" className="flex flex-col gap-3.5 p-4 sm:p-5">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="payments-search">{t('list.search')}</Label>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <SearchIcon
                aria-hidden
                className="pointer-events-none absolute inset-s-3 top-1/2 size-4 -translate-y-1/2 text-gray-400"
              />
              <Input
                id="payments-search"
                type="search"
                dir="auto"
                autoComplete="off"
                maxLength={100}
                value={q}
                disabled={!hydrated}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSearchPage(0);
                }}
                placeholder={t('list.placeholder')}
                aria-describedby={text.length === 1 ? 'payments-search-min' : undefined}
                className="ps-9"
                data-testid="payments-search"
              />
            </div>
            <Button
              variant="outline"
              className="h-11 md:hidden"
              aria-expanded={unfolded}
              aria-controls="payments-filters"
              disabled={!hydrated}
              onClick={() => setUnfolded((o) => !o)}
              data-testid="payments-filters-toggle"
            >
              <SlidersHorizontalIcon aria-hidden />
              {active > 0
                ? t('pieces', { name: t('list.filters'), count: active })
                : t('list.filters')}
            </Button>
          </div>
          {text.length === 1 && (
            <p id="payments-search-min" className="meta-line">
              {t('list.min')}
            </p>
          )}
        </div>
        <div
          id="payments-filters"
          className={cn(
            'grid-cols-2 gap-3 md:grid md:grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))]',
            unfolded ? 'grid' : 'hidden',
          )}
        >
          {date('from', t('list.from'))}
          {date('to', t('list.to'))}
          {kind === 'payments' && (
            <>
              {select(
                'method',
                t('list.method'),
                METHODS.map((m) => ({ value: m, label: t(`method.${m}`) })),
              )}
              {select(
                'status',
                t('list.status'),
                STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) })),
              )}
            </>
          )}
          {select(
            'person',
            kind === 'payments' ? t('list.person') : t('list.reversedBy'),
            people.map((p) => ({ value: p.userId, label: staffName(p) })),
          )}
        </div>
      </div>

      <div
        aria-live="polite"
        aria-busy={searching && search.status === 'loading'}
        className="border-t border-gray-200 dark:border-gray-800"
      >
        {failed ? (
          <LoadError
            testId="payments-error"
            expired={searching && search.status === 'expired'}
            {...(searching
              ? { onRetry: () => setAttempt((n) => n + 1) }
              : { href: hrefOf(applied, urlPage) })}
          />
        ) : !shown ? (
          <p role="status" className="p-8 text-center text-gray-600 dark:text-gray-400">
            {t('loading')}
          </p>
        ) : shown.content.length === 0 ? (
          <Centered
            title={kind === 'payments' ? t('list.noResult') : t('list.noReversal')}
            testId="payments-no-result"
          >
            {(searching || active > 0) && (
              <Button
                variant="outline"
                className="h-11"
                onClick={clear}
                data-testid="payments-clear"
              >
                {t('list.clear')}
              </Button>
            )}
          </Centered>
        ) : (
          <>
            {kind === 'payments' ? (
              <Payments
                establishmentId={establishmentId}
                items={shown.content as PaymentListItem[]}
              />
            ) : (
              <Reversals
                establishmentId={establishmentId}
                items={shown.content as PaymentReversal[]}
              />
            )}
            <div className="border-t border-gray-200 px-4 py-3 sm:px-5 dark:border-gray-800">
              {searching ? (
                <SearchPager page={shown.page} onPage={setSearchPage} />
              ) : (
                <ListPager page={shown.page} hrefFor={(n) => hrefOf(applied, n)} />
              )}
            </div>
          </>
        )}
      </div>
    </ListCard>
  );
}

function Filter({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

/** Pages of a search: buttons, because the text is not in the URL. */
function SearchPager({ page, onPage }: { page: PageMetadata; onPage: (page: number) => void }) {
  const ts = useTranslations('students');
  if (page.totalPages <= 1) {
    return <ListPager page={page} hrefFor={() => '/payments'} />;
  }
  return (
    <nav aria-label={ts('common.pagination')} className="flex items-center justify-between gap-2">
      <bdi dir="ltr" className="text-gray-600 tabular-nums dark:text-gray-400">
        {page.number + 1} / {page.totalPages}
      </bdi>
      <span className="flex gap-2">
        <Button
          variant="outline"
          className="h-11"
          disabled={page.number === 0}
          onClick={() => onPage(page.number - 1)}
        >
          {ts('common.prev')}
        </Button>
        <Button
          variant="outline"
          className="h-11"
          disabled={page.number + 1 >= page.totalPages}
          onClick={() => onPage(page.number + 1)}
          data-testid="search-next"
        >
          {ts('common.next')}
        </Button>
      </span>
    </nav>
  );
}

function Payments({
  establishmentId,
  items,
}: {
  establishmentId: string;
  items: PaymentListItem[];
}) {
  const t = useTranslations('payments');
  const familyText = useFamilyText();
  const staffName = useStaffName();
  return (
    <Table data-testid="payments-table">
      <TableHeader className="bg-gray-50 max-md:sr-only dark:bg-white/3">
        <TableRow>
          <TableHead className="max-md:hidden">{t('list.date')}</TableHead>
          <TableHead className="max-md:hidden">{t('list.receipt')}</TableHead>
          <TableHead>{t('list.family')}</TableHead>
          <TableHead className="max-md:hidden">{t('list.methods')}</TableHead>
          <TableHead className="max-md:hidden">{t('list.status')}</TableHead>
          <TableHead className="hidden lg:table-cell">{t('list.person')}</TableHead>
          <TableHead className="text-end">{t('list.amount')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((p) => {
          const href = paymentHref({ establishmentId, paymentId: p.id });
          const methods = p.methods
            .map((m) =>
              m.count > 1
                ? t('pieces', { name: t(`method.${m.method}`), count: m.count })
                : t(`method.${m.method}`),
            )
            .join(' + ');
          return (
            <ClickableRow key={p.id} href={href} testId="payment-row">
              <TableCell className="whitespace-nowrap tabular-nums max-md:hidden">
                {dayText(p.paymentDate)}
              </TableCell>
              <TableCell className="max-md:hidden">
                <Link
                  href={href}
                  prefetch={false}
                  className="font-medium text-brand-600 hover:underline dark:text-brand-400"
                >
                  <ReceiptNumber receipt={p.receipt} />
                </Link>
              </TableCell>
              <TableCell className="align-top font-medium text-gray-800 md:align-middle dark:text-white/90">
                {/* On a phone the family is the link, 44 px high with the lines below it. */}
                <Link
                  href={href}
                  prefetch={false}
                  className="flex flex-col gap-1 text-brand-600 md:hidden dark:text-brand-400"
                >
                  {familyText(p.family)}
                  <span className="meta-line">
                    {dayText(p.paymentDate)} · <ReceiptNumber receipt={p.receipt} />
                  </span>
                  <span className="meta-line">{methods}</span>
                  <PaymentStatusBadge status={p.status} />
                </Link>
                <span className="max-md:hidden">{familyText(p.family)}</span>
              </TableCell>
              <TableCell className="max-md:hidden">{methods}</TableCell>
              <TableCell className="max-md:hidden">
                <PaymentStatusBadge status={p.status} />
              </TableCell>
              <TableCell className="hidden lg:table-cell">{staffName(p.recordedBy)}</TableCell>
              <TableCell className="text-end align-top font-semibold text-gray-800 md:align-middle dark:text-white/90">
                {p.status === 'CANCELLED' ? (
                  <s className="font-normal text-gray-500">
                    <Amount value={p.total} />
                  </s>
                ) : (
                  <Amount value={p.total} />
                )}
              </TableCell>
            </ClickableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function Reversals({
  establishmentId,
  items,
}: {
  establishmentId: string;
  items: PaymentReversal[];
}) {
  const t = useTranslations('payments');
  const familyText = useFamilyText();
  const staffName = useStaffName();
  return (
    <ul
      className="divide-y divide-gray-200 px-4 sm:px-5 dark:divide-gray-800"
      data-testid="reversals"
    >
      {items.map((r) => {
        const refund = r.type === 'REFUND';
        return (
          <li
            key={r.refundId ?? r.paymentId}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3"
            data-testid="reversal"
          >
            <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2">
                <Badge color={refund ? 'warning' : 'error'} size="sm">
                  {refund ? t('list.refund') : t('list.cancelled')}
                </Badge>
                {r.refundCancelled && (
                  <Badge color="gray" size="sm">
                    {t('list.refundCancelled')}
                  </Badge>
                )}
                <strong className="font-medium text-gray-800 dark:text-white/90">
                  {familyText(r.family)}
                </strong>
              </span>
              <span className="meta-line">
                {[
                  dayText(todayInTunis(new Date(r.at))),
                  t('list.by', { name: staffName(r.by) }),
                  refund && r.method && t(`method.${r.method}`),
                  t('list.reason', { reason: isolate(r.reason) }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {!refund && r.recordedBy && (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="meta-line">
                    {t('list.recordedBy', { name: staffName(r.recordedBy) })}
                  </span>
                  {r.samePerson && (
                    <Badge
                      color="warning"
                      size="sm"
                      className="h-auto text-start whitespace-normal"
                      data-testid="same-person"
                    >
                      {t('list.samePerson')}
                    </Badge>
                  )}
                </span>
              )}
            </div>
            <strong className="font-semibold text-gray-800 dark:text-white/90">
              <Amount value={r.amount} />
            </strong>
            <Link
              href={paymentHref({ establishmentId, paymentId: r.paymentId })}
              prefetch={false}
              aria-label={t('list.viewNamed', { name: familyText(r.family) })}
              className={buttonVariants({
                variant: 'link',
                className: 'max-md:min-h-11 max-md:min-w-11',
              })}
            >
              {t('list.view')}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
