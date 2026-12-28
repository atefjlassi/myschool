'use client';

import { SearchIcon, SlidersHorizontalIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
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
        <Centered
          title={t('list.emptyTitle')}
          description={t('list.empty')}
          testId="payments-empty"
        >
          {canRecord && (
            <Link
              href={newPaymentHref(establishmentId)}
              prefetch={false}
              className={buttonVariants()}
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
        <NativeSelectOption value="">{t('list.all')}</NativeSelectOption>
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Filter>
  );

  return (
    <ListCard testId="payments-card">
      <div role="search" className="flex flex-col gap-4 p-4">
        <Field>
          <FieldLabel htmlFor="payments-search">{t('list.search')}</FieldLabel>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <SearchIcon
                aria-hidden
                className="pointer-events-none absolute inset-s-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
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
              className="md:hidden"
              aria-expanded={unfolded}
              aria-controls="payments-filters"
              disabled={!hydrated}
              onClick={() => setUnfolded((o) => !o)}
              data-testid="payments-filters-toggle"
            >
              <SlidersHorizontalIcon data-icon="inline-start" aria-hidden />
              {active > 0
                ? t('pieces', { name: t('list.filters'), count: active })
                : t('list.filters')}
            </Button>
          </div>
          {text.length === 1 && (
            <FieldDescription id="payments-search-min">{t('list.min')}</FieldDescription>
          )}
        </Field>
        <div
          id="payments-filters"
          className={cn(
            'grid-cols-2 gap-4 md:grid md:grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))]',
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
        className="border-t"
      >
        {failed ? (
          <div className="p-4">
            <LoadError
              testId="payments-error"
              expired={searching && search.status === 'expired'}
              {...(searching
                ? { onRetry: () => setAttempt((n) => n + 1) }
                : { href: hrefOf(applied, urlPage) })}
            />
          </div>
        ) : !shown ? (
          <p role="status" className="p-8 text-center text-muted-foreground">
            {t('loading')}
          </p>
        ) : shown.content.length === 0 ? (
          <Centered
            title={kind === 'payments' ? t('list.noResult') : t('list.noReversal')}
            testId="payments-no-result"
          >
            {(searching || active > 0) && (
              <Button variant="outline" onClick={clear} data-testid="payments-clear">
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
            <div className="border-t px-4 py-3">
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
    <Field className="min-w-0">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children}
    </Field>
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
      <bdi dir="ltr" className="text-muted-foreground tabular-nums">
        {page.number + 1} / {page.totalPages}
      </bdi>
      <span className="flex gap-2">
        <Button
          variant="outline"
          disabled={page.number === 0}
          onClick={() => onPage(page.number - 1)}
        >
          {ts('common.prev')}
        </Button>
        <Button
          variant="outline"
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
      <TableHeader className="max-md:sr-only">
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
                  className="font-medium underline-offset-4 hover:underline"
                >
                  <ReceiptNumber receipt={p.receipt} />
                </Link>
              </TableCell>
              <TableCell className="font-medium max-md:ps-4 max-md:align-top">
                {/* On a phone the family is the link, 44 px high with the lines below it. */}
                <Link href={href} prefetch={false} className="flex flex-col gap-1 md:hidden">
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
              <TableCell className="text-end font-medium max-md:align-top">
                {p.status === 'CANCELLED' ? (
                  <s className="font-normal text-muted-foreground">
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
    <ul className="divide-y px-4" data-testid="reversals">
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
                <Badge variant={refund ? 'warning' : 'destructive'}>
                  {refund ? t('list.refund') : t('list.cancelled')}
                </Badge>
                {r.refundCancelled && (
                  <Badge variant="secondary">{t('list.refundCancelled')}</Badge>
                )}
                <strong className="font-medium">{familyText(r.family)}</strong>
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
                      variant="warning"
                      className="h-auto text-start whitespace-normal"
                      data-testid="same-person"
                    >
                      {t('list.samePerson')}
                    </Badge>
                  )}
                </span>
              )}
            </div>
            <strong className="font-medium">
              <Amount value={r.amount} />
            </strong>
            <Link
              href={paymentHref({ establishmentId, paymentId: r.paymentId })}
              prefetch={false}
              aria-label={t('list.viewNamed', { name: familyText(r.family) })}
              className={buttonVariants({ variant: 'link' })}
            >
              {t('list.view')}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
