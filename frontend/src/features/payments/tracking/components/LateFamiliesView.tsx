'use client';

import { ChevronDownIcon, PhoneIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment, useEffect, useRef, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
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
import { monthName } from '@/features/fees/plan';
import { pageHref } from '@/features/students/components/ListPager';
import { ListCard } from '@/features/students/components/ListTabs';
import { Link, useRouter } from '@/i18n/navigation';
import { isZero } from '@/lib/money';
import { cn } from '@/lib/utils';
import { Centered, LoadError, useFamilyText, useFirstNames } from '../../components/bits';
import {
  amountText,
  dayText,
  firstName,
  groupLines,
  installmentLine,
  listJoin,
  ltr,
  personText,
  severalYears,
} from '../../format';
import { lateParams, newPaymentHref } from '../../links';
import {
  type FamilyAccount,
  LATE_DAYS,
  type LateDays,
  type LateFamily,
  type LateFamilyPage,
  type LateSearchAnswer,
  type MoneyOverview,
  type MoneyTotals,
} from '../../types';
import type { LevelOption } from '../data';
import { type LateFilters, SITUATIONS } from '../filters';
import { ListSearch, pageBefore, Pager, useKeptText } from './search-parts';
import { MoneyTotalsLine, NobodyLate } from './Totals';

/** `+21620000104` → "+216 20 000 104". */
export const phoneText = (phone: string) =>
  ltr(phone.replace(/^(\+216)(\d{2})(\d{3})(\d{3})$/, '$1 $2 $3 $4'));

/** "Impayés" (F-106 AC-1 to AC-16): the families with something late, to call them. */
export function LateFamiliesView({
  establishmentId,
  filters,
  data,
  totals,
  overview,
  levels,
  canRecord,
}: {
  establishmentId: string;
  filters: LateFilters;
  data: LateFamilyPage | null;
  /** OWNER only. */
  totals: MoneyTotals | null;
  overview: MoneyOverview | null;
  levels: LevelOption[];
  canRecord: boolean;
}) {
  const t = useTranslations('tracking');
  const tp = useTranslations('payments');
  const locale = useLocale();
  const router = useRouter();
  const hydrated = useHydrated();
  const [q, setQ] = useKeptText(`late/${establishmentId}`);
  const [searchPage, setSearchPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const text = q.trim();
  const searching = text.length >= 2;
  const { page: urlPage, sort, ...applied } = filters;
  const search = useBff<LateSearchAnswer>(
    '/bff/late-families',
    searching
      ? { establishmentId, q: text, ...applied, sort, page: searchPage, totals: totals !== null }
      : null,
    { delay: 300, reloadKey: attempt },
  );
  const shown = searching ? search.data : data;
  const last = pageBefore(searching ? search.data : null, searchPage);
  if (last !== null) setSearchPage(last);
  const active = Object.values(applied).filter(Boolean).length;
  const hrefOf = (f: Partial<LateFilters>, page = 0) =>
    pageHref('/payments', lateParams(establishmentId, f), page);

  /** What was asked last: a second filter may come before the page of the first one. */
  const asked = useRef(filters);
  useEffect(() => {
    asked.current = filters;
  }, [filters]);
  const filter = (patch: Partial<LateFilters>) => {
    setSearchPage(0);
    asked.current = { ...asked.current, ...patch };
    router.replace(hrefOf(asked.current), { scroll: false });
  };
  const clear = () => {
    setQ('');
    setSearchPage(0);
    filter({ level: undefined, schoolClass: undefined, lateDays: undefined, situation: undefined });
  };
  const failed = searching ? search.status === 'error' || search.status === 'expired' : !data;
  const classes = levels
    .filter((l) => !filters.level || l.id === filters.level)
    .flatMap((l) => l.classes);
  const found = searching ? search.data?.foundLate : active > 0 ? totals?.foundLate : null;

  return (
    <div className="flex flex-col gap-4">
      {totals && <MoneyTotalsLine totals={totals} found={found} />}
      <ListCard testId="late-card">
        <ListSearch
          id="late-search"
          label={t('late.search')}
          placeholder={t('grid.studentPlaceholder')}
          value={q}
          onChange={(next) => {
            setQ(next);
            setSearchPage(0);
          }}
          active={active}
        >
          <FieldSelect
            id="late-level"
            label={t('late.level')}
            value={filters.level ?? ''}
            disabled={!hydrated}
            placeholder={t('late.allLevels')}
            onValueChange={(id) => filter({ level: id || undefined, schoolClass: undefined })}
            options={levels.map((l) => ({
              value: l.id,
              label: locale === 'ar' ? l.labelAr : l.labelFr,
            }))}
            data-testid="late-level"
          />
          <FieldSelect
            id="late-class"
            label={t('late.class')}
            value={filters.schoolClass ?? ''}
            disabled={!hydrated}
            placeholder={t('late.allClasses')}
            onValueChange={(id) => filter({ schoolClass: id || undefined })}
            options={classes.map((c) => ({ value: c.id, label: c.label }))}
            data-testid="late-class"
          />
          <FieldSelect
            id="late-days"
            label={t('late.since')}
            value={filters.lateDays ?? ''}
            disabled={!hydrated}
            placeholder={t('late.anySince')}
            onValueChange={(d) => filter({ lateDays: (d || undefined) as LateDays | undefined })}
            options={LATE_DAYS.map((d) => ({ value: d, label: t(`late.days.${d}`) }))}
            data-testid="late-days"
          />
          <FieldSelect
            id="late-situation"
            label={t('late.situation')}
            value={filters.situation ?? ''}
            disabled={!hydrated}
            placeholder={t('late.anySituation')}
            onValueChange={(s) =>
              filter({ situation: (s || undefined) as LateFilters['situation'] })
            }
            options={SITUATIONS.map((s) => ({ value: s, label: t(`late.${s}`) }))}
            data-testid="late-situation"
          />
          <FieldSelect
            id="late-sort"
            label={t('late.sort')}
            value={sort}
            disabled={!hydrated}
            onValueChange={(s) => filter({ sort: s as LateFilters['sort'] })}
            options={[
              { value: 'late,desc', label: t('late.sortAmount') },
              { value: 'lateSince,asc', label: t('late.sortOldest') },
            ]}
            data-testid="late-sort"
          />
        </ListSearch>
        <div
          aria-live="polite"
          aria-busy={searching && search.status === 'loading'}
          className="border-t"
        >
          {failed ? (
            <div className="p-4">
              <LoadError
                testId="late-error"
                expired={searching && search.status === 'expired'}
                {...(searching
                  ? { onRetry: () => setAttempt((n) => n + 1) }
                  : { href: hrefOf({ ...applied, sort }, urlPage) })}
              />
            </div>
          ) : !shown ? (
            <p role="status" className="p-8 text-center text-muted-foreground">
              {tp('loading')}
            </p>
          ) : shown.content.length === 0 ? (
            searching || active > 0 ? (
              <Centered
                title={t('empty.filtersTitle')}
                description={t('empty.filters')}
                testId="late-no-result"
              >
                <Button variant="outline" onClick={clear} data-testid="late-clear">
                  {t('empty.clear')}
                </Button>
              </Centered>
            ) : (
              <NobodyLate overview={overview} />
            )
          ) : (
            <>
              <Families
                establishmentId={establishmentId}
                items={shown.content}
                canRecord={canRecord}
              />
              <div className="border-t px-4 py-3">
                <Pager
                  page={shown.page}
                  hrefFor={(n) => hrefOf({ ...applied, sort }, n)}
                  onPage={searching ? setSearchPage : undefined}
                />
              </div>
            </>
          )}
        </div>
      </ListCard>
    </div>
  );
}

function Families({
  establishmentId,
  items,
  canRecord,
}: {
  establishmentId: string;
  items: readonly LateFamily[];
  canRecord: boolean;
}) {
  const t = useTranslations('tracking');
  const [opened, setOpened] = useState<string | null>(null);
  const toggle = (id: string) => setOpened((o) => (o === id ? null : id));
  return (
    <>
      <Table className="max-lg:hidden" data-testid="late-table">
        <TableHeader>
          <TableRow>
            <TableHead>{t('late.family')}</TableHead>
            <TableHead className="text-end">{t('late.amount')}</TableHead>
            <TableHead>{t('late.sinceCol')}</TableHead>
            <TableHead className="text-end">{t('late.toCome')}</TableHead>
            <TableHead>{t('late.guardian')}</TableHead>
            <TableHead>
              <span className="sr-only">{t('late.pay')}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((f) => (
            <Fragment key={f.family.id}>
              <TableRow data-testid="late-family" data-family={f.family.id}>
                <TableCell className="whitespace-normal">
                  <div className="flex items-start gap-2">
                    <DetailsButton family={f} open={opened === f.family.id} onToggle={toggle} />
                    <div className="min-w-0">
                      <FamilyName family={f} />
                      <Children family={f} />
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-end align-top whitespace-normal">
                  <strong className="font-semibold text-destructive" data-testid="late-amount">
                    <Amount value={f.late} />
                  </strong>
                  <Marks family={f} className="justify-end" />
                </TableCell>
                <TableCell className="align-top">
                  {dayText(f.lateSince)}
                  <span className="block meta-line">{t('late.nDays', { n: f.lateDays })}</span>
                </TableCell>
                <TableCell className="text-end align-top text-muted-foreground">
                  <Amount value={f.toCome} />
                </TableCell>
                <TableCell className="align-top whitespace-normal">
                  <Contact family={f} />
                </TableCell>
                <TableCell className="text-end align-top">
                  {canRecord && <PayLink establishmentId={establishmentId} family={f} />}
                </TableCell>
              </TableRow>
              {opened === f.family.id && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="bg-muted/50 whitespace-normal">
                    <LateLines establishmentId={establishmentId} family={f} />
                  </TableCell>
                </TableRow>
              )}
            </Fragment>
          ))}
        </TableBody>
      </Table>
      <ul className="divide-y lg:hidden" data-testid="late-cards">
        {items.map((f) => (
          <li key={f.family.id} className="flex flex-col gap-2 p-4" data-testid="late-family">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <FamilyName family={f} />
                <Children family={f} />
              </div>
              <div className="text-end">
                <strong className="font-semibold text-destructive">
                  <Amount value={f.late} />
                </strong>
                <span className="block meta-line">
                  {t('late.sinceDate', { date: dayText(f.lateSince) })}
                </span>
              </div>
            </div>
            <Marks family={f} />
            <div className="flex flex-wrap items-center gap-2">
              <CallLink family={f} />
              {canRecord && <PayLink establishmentId={establishmentId} family={f} short />}
              <span className="ms-auto">
                <DetailsButton family={f} open={opened === f.family.id} onToggle={toggle} />
              </span>
            </div>
            {opened === f.family.id && <LateLines establishmentId={establishmentId} family={f} />}
          </li>
        ))}
      </ul>
    </>
  );
}

function FamilyName({ family: f }: { family: LateFamily }) {
  const familyText = useFamilyText();
  const name = familyText(f.family);
  return f.family.visible ? (
    <Link
      href={`/families/${f.family.id}`}
      prefetch={false}
      className="font-medium hover:underline"
      data-testid="late-family-link"
    >
      {name}
    </Link>
  ) : (
    <span className="font-medium">{name}</span>
  );
}

/** First name and class of each child with something charged here. */
function Children({ family: f }: { family: LateFamily }) {
  const locale = useLocale();
  return (
    <span className="flex flex-wrap gap-x-3 meta-line">
      {f.students.map((s) => (
        <span key={s.student.id}>
          {firstName(s.student, locale)}{' '}
          {f.family.visible ? (s.className ?? s.levelShortCode ?? '') : ltr(s.student.matricule)}
        </span>
      ))}
    </span>
  );
}

function Marks({ family: f, className }: { family: LateFamily; className?: string }) {
  const t = useTranslations('tracking');
  const former = f.students.some((s) => s.former && !isZero(s.late));
  const earlier = !isZero(f.lateOfEarlierYears);
  if (!f.rejectedCheque && !former && !earlier && isZero(f.credit)) return null;
  return (
    <span className={cn('flex flex-wrap items-center gap-1.5 text-sm', className)}>
      {f.rejectedCheque && <Badge variant="destructive">{t('late.rejected')}</Badge>}
      {former && <Badge variant="secondary">{t('late.former')}</Badge>}
      {!isZero(f.credit) && (
        <Badge variant="info">{t('late.credit', { amount: amountText(f.credit) })}</Badge>
      )}
      {earlier && (
        <span className="meta-line">
          {t('late.earlier', { amount: amountText(f.lateOfEarlierYears) })}
        </span>
      )}
    </span>
  );
}

function CallLink({ family: f }: { family: LateFamily }) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  const contact = f.contact;
  if (!contact) return null;
  if (!contact.phone) return <span className="meta-line">{t('late.noPhone')}</span>;
  return (
    <a
      href={`tel:${contact.phone}`}
      aria-label={t('late.callNamed', {
        name: personText(contact.guardian, locale),
        phone: phoneText(contact.phone),
      })}
      className={buttonVariants({ variant: 'outline', className: 'max-md:h-11' })}
      data-testid="late-call"
    >
      <PhoneIcon data-icon="inline-start" />
      {t('late.call')}
    </a>
  );
}

/** A former school has no contact: names only (AC-8). */
function Contact({ family: f }: { family: LateFamily }) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  const { contact } = f;
  if (!contact) {
    return (
      <span className="text-muted-foreground">
        {listJoin(
          f.guardians.filter((g) => g.primary).map((g) => personText(g, locale)),
          locale,
        )}
      </span>
    );
  }
  return (
    <>
      {personText(contact.guardian, locale)}
      {contact.phone ? (
        <a
          href={`tel:${contact.phone}`}
          className="flex w-fit items-center gap-1.5 text-link"
          data-testid="late-phone"
        >
          <PhoneIcon aria-hidden className="size-3.5" />
          {phoneText(contact.phone)}
        </a>
      ) : (
        <span className="block meta-line">{t('late.noPhone')}</span>
      )}
    </>
  );
}

function PayLink({
  establishmentId,
  family: f,
  short = false,
}: {
  establishmentId: string;
  family: LateFamily;
  short?: boolean;
}) {
  const t = useTranslations('tracking');
  const familyText = useFamilyText();
  return (
    <Link
      href={newPaymentHref(establishmentId, f.family.id)}
      prefetch={false}
      aria-label={t('late.payNamed', { name: familyText(f.family) })}
      className={buttonVariants({
        variant: 'outline',
        size: short ? 'default' : 'sm',
        className: 'max-md:h-11',
      })}
      data-testid="late-pay"
    >
      {short ? t('late.payShort') : t('late.pay')}
    </Link>
  );
}

function DetailsButton({
  family: f,
  open,
  onToggle,
}: {
  family: LateFamily;
  open: boolean;
  onToggle: (id: string) => void;
}) {
  const t = useTranslations('tracking');
  const hydrated = useHydrated();
  const familyText = useFamilyText();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-expanded={open}
      aria-label={t('late.details', { name: familyText(f.family) })}
      disabled={!hydrated}
      onClick={() => onToggle(f.family.id)}
      className="shrink-0 max-md:size-11"
      data-testid="late-details"
    >
      <ChevronDownIcon className={cn('transition-transform', open && 'rotate-180')} />
    </Button>
  );
}

/** The late installments of a family, from its account: the same amounts as on its page (AC-5). */
function LateLines({
  establishmentId,
  family: f,
}: {
  establishmentId: string;
  family: LateFamily;
}) {
  const t = useTranslations('tracking');
  const tp = useTranslations('payments');
  const locale = useLocale();
  const nameOf = useFirstNames(f.family.students);
  const [attempt, setAttempt] = useState(0);
  const answer = useBff<FamilyAccount>(
    '/bff/family-account',
    { establishmentId, familyId: f.family.id },
    { reloadKey: attempt },
  );
  if (answer.status === 'error' || answer.status === 'expired') {
    return (
      <LoadError
        testId="late-lines-error"
        expired={answer.status === 'expired'}
        onRetry={() => setAttempt((n) => n + 1)}
      />
    );
  }
  if (!answer.data) return <p role="status">{tp('loading')}</p>;
  const late = answer.data.installments.filter((i) => i.label === 'LATE');
  const withYear = severalYears(late);
  const groups = groupLines(
    late.map((i) => installmentLine(i, i.left)),
    locale,
  );
  return (
    <Table data-testid="late-lines">
      <TableHeader>
        <TableRow>
          <TableHead>{t('late.student')}</TableHead>
          <TableHead>{t('late.month')}</TableHead>
          <TableHead className="max-md:hidden">{t('late.fees')}</TableHead>
          <TableHead className="max-md:hidden">{t('late.due')}</TableHead>
          <TableHead className="text-end">{t('late.left')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map((g) => (
          <TableRow key={g.key}>
            <TableCell>{nameOf(g.studentId)}</TableCell>
            <TableCell className="first-letter:uppercase">
              {monthName(g.month, locale, withYear)}
            </TableCell>
            <TableCell className="whitespace-normal max-md:hidden">
              {listJoin(g.fees, locale)}
            </TableCell>
            <TableCell className="max-md:hidden">{dayText(g.dueDate)}</TableCell>
            <TableCell className="text-end">
              <Amount value={g.amount} />
              {g.partOf && (
                <span className="block meta-line">
                  {t('late.partOf', { amount: amountText(g.partOf) })}
                </span>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
