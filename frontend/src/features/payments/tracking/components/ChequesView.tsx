'use client';

import { CheckCheckIcon, LandmarkIcon, TriangleAlertIcon, Undo2Icon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { NavTabs } from '@/components/NavTabs';
import { ResultToast } from '@/components/ResultToast';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldLabel } from '@/components/ui/field';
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
import { pageHref } from '@/features/students/components/ListPager';
import { ListCard } from '@/features/students/components/ListTabs';
import { Link, useRouter } from '@/i18n/navigation';
import { formatMoney, sumAmounts } from '@/lib/money';
import type { clearCheques, depositCheques, rejectMeans, undoDeposits } from '../../actions';
import { Centered, LoadError, useFamilyText, useMeansText } from '../../components/bits';
import { DayField } from '../../components/DayField';
import { RejectDialog } from '../../components/MeansDialogs';
import { amountText, dayText } from '../../format';
import { chequeParams, newPaymentHref, paymentHref } from '../../links';
import {
  CHEQUE_GROUPS,
  type ChequeGroup,
  type ChequeItem,
  type ChequePage,
  type MoneyOverview,
  type MoneyTotals,
} from '../../types';
import type { ChequeFilters } from '../filters';
import { ChequeBatchDialog, type BatchKind } from './ChequeBatchDialog';
import { ListSearch, pageBefore, Pager, useKeptText } from './search-parts';

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
/** A cheque that waits for so long was probably forgotten. */
const FORGOTTEN_DAYS = 30;

/** "Chèques et traites" (F-106 AC-17 to AC-26): four groups, and one action on several. */
export function ChequesView({
  tenantId,
  establishmentId,
  school,
  filters,
  data,
  totals,
  overview,
  today,
  canAct,
  canRecord,
  actions,
}: {
  tenantId: string;
  establishmentId: string;
  /** Of `payment.establishment` in the dialogs. */
  school: { id: string; nameFr: string; nameAr?: string | null };
  filters: ChequeFilters;
  data: ChequePage | null;
  /** OWNER only. */
  totals: MoneyTotals | null;
  overview: MoneyOverview | null;
  /** `YYYY-MM-DD` in Tunis. */
  today: string;
  /** OWNER, DIRECTOR or ACCOUNTANT, organization not suspended. */
  canAct: boolean;
  canRecord: boolean;
  actions: {
    deposit: typeof depositCheques;
    undoDeposit: typeof undoDeposits;
    clear: typeof clearCheques;
    reject: typeof rejectMeans;
  };
}) {
  const t = useTranslations('tracking');
  const tp = useTranslations('payments');
  const locale = useLocale();
  const router = useRouter();
  const hydrated = useHydrated();
  const [q, setQ] = useKeptText(`cheques/${establishmentId}`);
  const [searchPage, setSearchPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [batch, setBatch] = useState<BatchKind | null>(null);
  const [rejecting, setRejecting] = useState<ChequeItem | null>(null);
  const [done, setDone] = useState<{ n: number; text: string } | null>(null);
  const text = q.trim();
  const searching = text.length >= 2;
  const { page: urlPage, ...applied } = filters;
  const { group } = filters;
  const search = useBff<ChequePage>(
    '/bff/cheques',
    searching ? { establishmentId, q: text, ...applied, page: searchPage } : null,
    { delay: 300, reloadKey: attempt },
  );
  const shown = searching ? search.data : data;
  const last = pageBefore(searching ? search.data : null, searchPage);
  if (last !== null) setSearchPage(last);
  const active = [filters.method, filters.bank, filters.from, filters.to].filter(Boolean).length;
  const hrefOf = (f: Partial<ChequeFilters>, page = 0) =>
    pageHref('/payments', chequeParams(establishmentId, f), page);

  const asked = useRef(filters);
  useEffect(() => {
    asked.current = filters;
  }, [filters]);
  const filter = (patch: Partial<ChequeFilters>) => {
    setSearchPage(0);
    setTicked(new Set());
    asked.current = { ...asked.current, ...patch };
    router.replace(hrefOf(asked.current), { scroll: false });
  };
  const clear = () => {
    setQ('');
    filter({ method: undefined, bank: undefined, from: undefined, to: undefined });
  };

  const failed = searching ? search.status === 'error' || search.status === 'expired' : !data;
  const items = shown?.content ?? [];
  const canTick = canAct && group !== 'REJECTED';
  // Only what is on the screen can be ticked, so only that is counted.
  const chosen = canTick ? items.filter((c) => ticked.has(c.id)) : [];
  const countOf = (g: ChequeGroup) => shown?.counts.find((c) => c.group === g)?.count;
  const groupTotal =
    totals && !searching && active === 0
      ? totals.cheques.find((c) => c.group === group)?.total
      : undefined;
  const finish = (message: string) => {
    setBatch(null);
    setRejecting(null);
    setTicked(new Set());
    setAttempt((n) => n + 1);
    setDone((d) => ({ n: (d?.n ?? 0) + 1, text: message }));
  };

  if (overview && !overview.anyCheque) {
    return (
      <ListCard testId="cheques-card">
        <Centered
          title={t('empty.chequesTitle')}
          description={t('empty.cheques')}
          testId="cheques-never"
        >
          {canRecord && (
            <Link
              href={newPaymentHref(establishmentId)}
              prefetch={false}
              className={buttonVariants()}
            >
              {tp('new')}
            </Link>
          )}
        </Centered>
      </ListCard>
    );
  }

  const day = (name: 'from' | 'to') => (
    <Field className="min-w-0">
      <FieldLabel htmlFor={`cheques-${name}`}>{t(`cheques.${name}`)}</FieldLabel>
      <DayField
        id={`cheques-${name}`}
        day={filters[name] ?? ''}
        onDay={(d) => filter({ [name]: d || undefined })}
      />
    </Field>
  );

  return (
    <div className="flex flex-col gap-4">
      <ListCard testId="cheques-card">
        <ListSearch
          id="cheques-search"
          label={t('cheques.search')}
          placeholder={t('cheques.placeholder')}
          value={q}
          onChange={(next) => {
            setQ(next);
            setSearchPage(0);
            setTicked(new Set());
          }}
          active={active}
        >
          <FieldSelect
            id="cheques-method"
            label={t('cheques.type')}
            value={filters.method ?? ''}
            disabled={!hydrated}
            placeholder={t('cheques.anyType')}
            onValueChange={(m) => filter({ method: (m || undefined) as ChequeFilters['method'] })}
            options={(['CHEQUE', 'BILL_OF_EXCHANGE'] as const).map((m) => ({
              value: m,
              label: t(`cheques.type${m}`),
            }))}
            data-testid="cheques-method"
          />
          <FieldSelect
            id="cheques-bank"
            label={t('cheques.bank')}
            value={filters.bank ?? ''}
            disabled={!hydrated}
            placeholder={t('cheques.anyBank')}
            onValueChange={(bank) => filter({ bank: bank || undefined })}
            options={[
              ...new Set([...(shown?.banks ?? []), ...(filters.bank ? [filters.bank] : [])]),
            ].map((b) => ({ value: b, label: b }))}
            data-testid="cheques-bank"
          />
          {day('from')}
          {day('to')}
        </ListSearch>
        <NavTabs
          label={t('cheques.groups')}
          scroll={false}
          prefetch={false}
          className="px-4"
          tabs={CHEQUE_GROUPS.map((g) => ({
            label: t(`cheques.group.${g}`),
            href: hrefOf({ ...applied, group: g }),
            testId: `cheques-${g}`,
            current: g === group,
            count: countOf(g),
            attention: g === 'TO_DEPOSIT' || g === 'REJECTED',
          }))}
        />
        <div aria-live="polite" aria-busy={searching && search.status === 'loading'}>
          {failed ? (
            <div className="p-4">
              <LoadError
                testId="cheques-error"
                expired={searching && search.status === 'expired'}
                {...(searching
                  ? { onRetry: () => setAttempt((n) => n + 1) }
                  : { href: hrefOf(applied, urlPage) })}
              />
            </div>
          ) : !shown ? (
            <p role="status" className="p-8 text-center text-muted-foreground">
              {tp('loading')}
            </p>
          ) : items.length === 0 ? (
            <Centered
              title={searching || active > 0 ? t('cheques.noResult') : t(`cheques.none.${group}`)}
              testId="cheques-empty"
            >
              {searching || active > 0 ? (
                <Button variant="outline" onClick={clear} data-testid="cheques-clear">
                  {t('empty.clear')}
                </Button>
              ) : (
                group === 'TO_DEPOSIT' &&
                !!countOf('UPCOMING') && (
                  <Link
                    href={hrefOf({ group: 'UPCOMING' })}
                    prefetch={false}
                    className={buttonVariants({ variant: 'outline' })}
                  >
                    {t('cheques.seeUpcoming')}
                  </Link>
                )
              )}
            </Centered>
          ) : (
            <>
              <p className="flex flex-wrap justify-between gap-x-4 px-4 py-3 text-sm text-muted-foreground">
                <span>{t(`cheques.help.${group}`)}</span>
                {groupTotal && (
                  <span data-testid="cheques-total">
                    {t('cheques.total', { amount: formatMoney(groupTotal, locale) })}
                  </span>
                )}
              </p>
              <Cheques
                establishmentId={establishmentId}
                group={group}
                items={items}
                today={today}
                ticked={canTick ? ticked : null}
                disabled={!hydrated}
                onTick={(ids, on) =>
                  setTicked((old) => {
                    const next = new Set(old);
                    for (const id of ids) {
                      if (on) next.add(id);
                      else next.delete(id);
                    }
                    return next;
                  })
                }
                onReject={canAct ? setRejecting : undefined}
              />
              <div className="border-t px-4 py-3">
                <Pager
                  page={shown.page}
                  hrefFor={(n) => hrefOf(applied, n)}
                  onPage={searching ? setSearchPage : undefined}
                />
              </div>
            </>
          )}
        </div>
      </ListCard>

      {chosen.length > 0 && (
        <div
          role="region"
          aria-label={t('cheques.selected', { n: chosen.length })}
          className="sticky bottom-4 z-20 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-lg max-md:*:flex-1"
          data-testid="cheques-bar"
        >
          <p className="me-auto flex flex-wrap items-baseline gap-x-3 max-md:basis-full">
            <span>{t('cheques.selected', { n: chosen.length })}</span>
            <strong className="text-lg font-semibold" data-testid="cheques-sum">
              {formatMoney(sumAmounts(chosen.map((c) => c.amount)), locale)}
            </strong>
          </p>
          {group === 'DEPOSITED' ? (
            <Button
              type="button"
              variant="outline"
              className="max-md:h-11"
              onClick={() => setBatch('undo')}
              data-testid="cheques-undo"
            >
              <Undo2Icon data-icon="inline-start" className="rtl:-scale-x-100" />
              {t('cheques.undoDeposit')}
            </Button>
          ) : (
            <Button
              type="button"
              className="max-md:h-11"
              onClick={() => setBatch('deposit')}
              data-testid="cheques-deposit"
            >
              <LandmarkIcon data-icon="inline-start" />
              {t('cheques.deposit')}
            </Button>
          )}
          <Button
            type="button"
            variant={group === 'DEPOSITED' ? 'default' : 'outline'}
            className="max-md:h-11"
            onClick={() => setBatch('clear')}
            data-testid="cheques-clear-many"
          >
            <CheckCheckIcon data-icon="inline-start" />
            {t('cheques.clear')}
          </Button>
        </div>
      )}
      {batch && (
        <ChequeBatchDialog
          tenantId={tenantId}
          establishmentId={establishmentId}
          kind={batch}
          cheques={chosen}
          today={today}
          actions={actions}
          onStale={() => setAttempt((n) => n + 1)}
          onClose={() => setBatch(null)}
          onDone={() =>
            finish(
              batch === 'deposit'
                ? t('cheques.depositDone', { n: chosen.length })
                : batch === 'clear'
                  ? t('cheques.clearDone', { n: chosen.length })
                  : t('cheques.undoDone'),
            )
          }
        />
      )}
      {rejecting && (
        <RejectDialog
          tenantId={tenantId}
          payment={{
            id: rejecting.paymentId,
            version: rejecting.paymentVersion,
            paymentDate: rejecting.paymentDate,
            establishment: school,
            family: rejecting.family,
          }}
          means={rejecting}
          action={actions.reject}
          onClose={() => setRejecting(null)}
          onDone={() => finish(t('cheques.rejectDone'))}
        />
      )}
      {done && (
        <ResultToast tone="success" text={done.text} trigger={done.n} testId="cheques-done" />
      )}
    </div>
  );
}

function Cheques({
  establishmentId,
  group,
  items,
  today,
  ticked,
  disabled,
  onTick,
  onReject,
}: {
  establishmentId: string;
  group: ChequeGroup;
  items: readonly ChequeItem[];
  today: string;
  /** `null`: nothing to tick here, or not with this role. */
  ticked: ReadonlySet<string> | null;
  disabled: boolean;
  onTick: (ids: string[], on: boolean) => void;
  onReject?: (cheque: ChequeItem) => void;
}) {
  const t = useTranslations('tracking');
  const tp = useTranslations('payments');
  const familyText = useFamilyText();
  const meansText = useMeansText();
  const all = !!ticked && items.every((c) => ticked.has(c.id));
  const some = !!ticked && !all && items.some((c) => ticked.has(c.id));

  const info = (c: ChequeItem) => {
    if (group === 'DEPOSITED' && c.depositedOn) {
      return t('cheques.depositedOn', { date: dayText(c.depositedOn) });
    }
    if (group === 'REJECTED' && c.statusDate) {
      return t('cheques.rejectedOn', { date: dayText(c.statusDate) });
    }
    if (group !== 'TO_DEPOSIT') return null;
    const n = daysBetween(c.date, today);
    const text = t('cheques.ago', { n });
    return n > FORGOTTEN_DAYS ? (
      <span className="inline-flex items-center gap-1 font-medium text-destructive">
        <TriangleAlertIcon aria-hidden className="size-3.5" />
        {text}
      </span>
    ) : (
      text
    );
  };
  const tick = (c: ChequeItem) => (
    <Checkbox
      checked={ticked?.has(c.id) ?? false}
      disabled={disabled}
      onCheckedChange={(on) => onTick([c.id], on)}
      aria-label={t('cheques.tick', { means: meansText(c) })}
      className="max-md:size-6"
      data-testid="cheque-tick"
    />
  );
  const family = (c: ChequeItem) => (
    <>
      {familyText(c.family)}
      {c.familyLate && (
        <span className="block text-sm text-destructive" data-testid="cheque-family-late">
          {t('cheques.lateNow', { amount: amountText(c.familyLate) })}
        </span>
      )}
    </>
  );
  const holder = (c: ChequeItem) =>
    c.holderName && <bdi className="block meta-line">{c.holderName}</bdi>;
  const links = (c: ChequeItem) => (
    <span className="flex flex-wrap justify-end gap-2">
      {onReject && c.allowedActions.includes('REJECT') && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="max-md:h-11"
          disabled={disabled}
          aria-label={t('cheques.rejectNamed', { means: meansText(c) })}
          onClick={() => onReject(c)}
          data-testid="cheque-reject"
        >
          {t('cheques.reject')}
        </Button>
      )}
      <Link
        href={paymentHref({ establishmentId, paymentId: c.paymentId })}
        prefetch={false}
        aria-label={t('cheques.paymentNamed', { name: familyText(c.family) })}
        className={buttonVariants({ variant: 'outline', size: 'sm', className: 'max-md:h-11' })}
        data-testid="cheque-payment"
      >
        {t('cheques.payment')}
      </Link>
    </span>
  );

  return (
    <>
      <Table className="border-t max-lg:hidden" data-testid="cheques-table">
        <TableHeader>
          <TableRow>
            {ticked && (
              <TableHead className="w-10">
                <Checkbox
                  checked={all}
                  indeterminate={some}
                  disabled={disabled}
                  onCheckedChange={(on) =>
                    onTick(
                      items.map((c) => c.id),
                      on,
                    )
                  }
                  aria-label={t('cheques.tickAll')}
                  data-testid="cheques-tick-all"
                />
              </TableHead>
            )}
            <TableHead>{t('cheques.date')}</TableHead>
            {group !== 'UPCOMING' && <TableHead>{t('cheques.info')}</TableHead>}
            <TableHead>{t('cheques.paper')}</TableHead>
            <TableHead>{t('cheques.bank')}</TableHead>
            <TableHead>{t('cheques.family')}</TableHead>
            <TableHead className="text-end">{t('cheques.amount')}</TableHead>
            <TableHead>
              <span className="sr-only">{t('cheques.actions')}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((c) => (
            <TableRow
              key={c.id}
              data-state={ticked?.has(c.id) ? 'selected' : undefined}
              data-testid="cheque"
            >
              {ticked && <TableCell>{tick(c)}</TableCell>}
              <TableCell>{dayText(c.date)}</TableCell>
              {group !== 'UPCOMING' && (
                <TableCell className="text-muted-foreground">
                  {info(c)}
                  {c.rejectionReason && (
                    <span className="block meta-line">{tp(`reason.${c.rejectionReason}`)}</span>
                  )}
                </TableCell>
              )}
              <TableCell>
                {tp(`method.${c.method}`)} {c.number && <bdi dir="ltr">{c.number}</bdi>}
                {holder(c)}
              </TableCell>
              <TableCell>{c.bank && <bdi>{c.bank}</bdi>}</TableCell>
              <TableCell className="whitespace-normal">{family(c)}</TableCell>
              <TableCell className="text-end font-medium">
                <Amount value={c.amount} />
              </TableCell>
              <TableCell>{links(c)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ul
        aria-label={t('cheques.cards')}
        className="divide-y border-t lg:hidden"
        data-testid="cheques-cards"
      >
        {items.map((c) => (
          <li key={c.id} className="flex gap-3 p-4" data-testid="cheque">
            {ticked && (
              <span className="flex size-11 shrink-0 items-center justify-center">{tick(c)}</span>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="font-medium">{family(c)}</span>
                  <span className="block meta-line">{meansText(c)}</span>
                  {holder(c)}
                </span>
                <strong className="font-semibold">
                  <Amount value={c.amount} />
                </strong>
              </div>
              <span className="text-sm text-muted-foreground">
                {info(c)}
                {c.rejectionReason && <> · {tp(`reason.${c.rejectionReason}`)}</>}
              </span>
              {links(c)}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
