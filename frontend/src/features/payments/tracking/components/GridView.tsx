'use client';

import { CircleAlertIcon, PrinterIcon, SlidersHorizontalIcon, Undo2Icon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { FieldDate } from '@/components/FieldDate';
import { FieldSelect } from '@/components/FieldSelect';
import { Notice } from '@/components/Notice';
import { ResultToast } from '@/components/ResultToast';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { monthName } from '@/features/fees/plan';
import { pageHref } from '@/features/students/components/ListPager';
import { ListPanel } from '@/features/students/components/ListTabs';
import { useRouter } from '@/i18n/navigation';
import { isPlainDate } from '@/lib/dates';
import { formatMoney, isZero } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { payMonth } from '../../actions';
import { Centered, SUSPENDED_ID } from '../../components/bits';
import { MoneyField, useErrorText } from '../../components/MoneyField';
import { useOpenReceipt } from '../../components/ReceiptButtons';
import { receiptNumber } from '../../format';
import { gridParams } from '../../links';
import type { ActionFailure, GridClick, PaymentGrid } from '../../types';
import type { LevelOption, PlaceOption } from '../data';
import type { GridPlace } from '../filters';
import {
  BEFORE,
  cellOf,
  type GridFilters,
  groupsOf,
  isSettled,
  NO_FILTERS,
  olderLate,
  openingMonth,
} from '../grid';
import { GridCards } from './GridCards';
import { GridTable } from './GridTable';
import { BoxLegend, type BoxPlace, useWhat } from './MonthBox';
import { MonthWindow, type WindowActions, type WindowTarget } from './MonthWindow';
import { OpenPlan } from './Totals';
import { useGridClicks } from './use-grid-clicks';

/** One white sheet for the boxes of the months (ADR-0026). */
const SHEET = 'overflow-hidden rounded-xl bg-card ring-1 ring-border';
const HELP = 'myschool.payment-grid.help';
/** Time to read the message and to undo; the window can undo for 10 minutes. */
const SAVED_MS = 15_000;
const SAVED = 'grid-saved';

/** A month at the beginning of a sentence. */
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const WIDE = '(min-width: 80rem)';
/** `null` on the server: both layouts are sent, and CSS shows one of them. */
function useWide(): boolean | null {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(WIDE);
      media.addEventListener('change', changed);
      return () => media.removeEventListener('change', changed);
    },
    () => window.matchMedia(WIDE).matches,
    () => null,
  );
}

type Message = {
  id: number;
  tone: 'success' | 'destructive';
  text: string;
  /** One's own click: undo and print. */
  click?: GridClick;
  /** Another payment: print. */
  paymentId?: string;
};

type GridViewProps = {
  tenantId: string;
  establishmentId: string;
  place: GridPlace;
  grid: PaymentGrid;
  years: PlaceOption[];
  levels: LevelOption[];
  /** `YYYY-MM-DD` in Tunis. */
  today: string;
  /** Suspended organization. */
  readOnly: boolean;
  /** OWNER, DIRECTOR or ACCOUNTANT. */
  canChangeStatus: boolean;
  /** OWNER or DIRECTOR: cancel any payment, open the prices. */
  leads: boolean;
  actions: WindowActions & { pay: typeof payMonth };
};

/**
 * "Suivi par classe" (F-106 AC-45 to AC-61). The date of the payments stays when another class is chosen: the
 * list of yesterday is typed class after class. It is today each time the page is opened (AC-48).
 */
export function GridView(props: GridViewProps) {
  const [date, setDate] = useState(props.today);
  return (
    <GridOfPlace
      // Another level, class or year: no filter nor message of the one before.
      key={Object.values(props.place).join('/')}
      {...props}
      date={date}
      setDate={setDate}
    />
  );
}

/** Filters, the date of the payments, the table and its window. */
function GridOfPlace({
  tenantId,
  establishmentId,
  place,
  grid,
  years,
  levels,
  today,
  readOnly,
  canChangeStatus,
  leads,
  actions,
  date,
  setDate,
}: GridViewProps & { date: string; setDate: (date: string) => void }) {
  const t = useTranslations('tracking');
  const tp = useTranslations('payments');
  const tCode = useTranslations('errors.codes');
  const locale = useLocale();
  const router = useRouter();
  const hydrated = useHydrated();
  const wide = useWide();
  const errorText = useErrorText(grid.earliestPaymentDate);
  const what = useWhat(grid.academicYearLabel);

  const [filters, chooseFilters] = useState<GridFilters>(NO_FILTERS);
  /**
   * Students paid since the filters were chosen: they stay in the table. A row that leaves would put the next
   * one under the mouse, and the second press of a double click would pay it (AC-55).
   */
  const [stay, setStay] = useState<ReadonlySet<string>>(new Set());
  const setFilters = (next: Parameters<typeof chooseFilters>[0]) => {
    chooseFilters(next);
    setStay(new Set());
  };
  const keep = (studentId: string) => setStay((ids) => new Set(ids).add(studentId));
  const [unfolded, setUnfolded] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const [target, setTarget] = useState<WindowTarget | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [undoing, setUndoing] = useState(false);
  const count = useRef(0);
  const say = (next: Omit<Message, 'id'>) => setMessage({ ...next, id: ++count.current });

  const dateCode = !isPlainDate(date)
    ? 'date'
    : date > today
      ? 'future'
      : date < grid.earliestPaymentDate
        ? 'old'
        : null;

  const clicks = useGridClicks({
    grid,
    input: { tenantId, establishmentId, academicYearId: grid.academicYearId, paymentDate: date },
    action: actions.pay,
    onSaved: (at, click) => {
      const older = olderLate(click.row, at.month);
      say({
        tone: 'success',
        click,
        text: [
          t('toast.saved', {
            what: capital(what(at)),
            amount: formatMoney(click.amount, locale),
            receipt: receiptNumber(click.receipt),
          }),
          older && t('toast.older', { month: capital(monthText(older)) }),
        ]
          .filter(Boolean)
          .join(' '),
      });
    },
    onFailed: (at, failure) => {
      if (failure.code === 'payment.creditAvailable') return openWindow(at);
      say({ tone: 'destructive', text: failureText(failure) });
    },
  });
  const { students } = clicks;

  function monthText(month: string) {
    return month === BEFORE
      ? t('grid.beforeYear', { year: `\u2066${grid.academicYearLabel}\u2069` })
      : monthName(month, locale, false);
  }
  function failureText({ code, fieldErrors }: ActionFailure): string {
    if (fieldErrors?.paymentDate) return errorText('old');
    if (code === 'resource.conflict') return t('toast.conflict');
    return code && tCode.has(code) ? tCode(code) : tCode('server.error');
  }

  const openWindow = ({ row, month }: BoxPlace) => {
    setMessage(null);
    // Its buttons would stay above the window.
    toast.dismiss(SAVED);
    setTarget({ studentId: row.student.id, month, student: row.student });
  };
  function press(at: BoxPlace) {
    if (clicks.repeated(at)) return;
    const cell = cellOf(at.row, at.month);
    if (!cell) return;
    // A click never cancels; an older debt, a credit or a suspended school go through the window.
    if (isSettled(cell) || at.month === BEFORE || readOnly || !isZero(at.row.credit)) {
      return openWindow(at);
    }
    if (dateCode) {
      setAsked(date);
      document.getElementById('grid-date')?.focus();
      return say({ tone: 'destructive', text: t('grid.badDate') });
    }
    setMessage(null);
    keep(at.row.student.id);
    void clicks.pay(at);
  }
  // The rows are memoized: these two never change.
  const latest = useRef({ press, openWindow });
  useEffect(() => {
    latest.current = { press, openWindow };
  });
  const onPay = useCallback((at: BoxPlace) => latest.current.press(at), []);
  const onOpen = useCallback((at: BoxPlace) => latest.current.openWindow(at), []);
  const handlers = { isPending: clicks.isPending, disabled: !hydrated, onPay, onOpen };

  async function undo(click: GridClick) {
    setUndoing(true);
    const input = {
      tenantId,
      establishmentId,
      paymentId: click.paymentId,
      version: click.paymentVersion,
      reason: t('window.typo'),
    };
    const lost = (): ActionFailure => ({ ok: false, code: 'server.error' });
    let result = await actions.undo(input).catch(lost);
    // The receipt was opened: OWNER and DIRECTOR keep their own right (AC-52).
    if (leads && !result.ok && result.code === 'payment.undoNotAllowed') {
      result = await actions.cancel(input).catch(lost);
    }
    setUndoing(false);
    clicks.forgetPress();
    clicks.refresh();
    say(
      result.ok
        ? { tone: 'success', text: t('toast.undone') }
        : { tone: 'destructive', text: failureText(result) },
    );
  }

  const groups = groupsOf(grid, students, filters, stay);
  const hasBefore = students.some((s) => cellOf(s, BEFORE));
  const [month, setMonth] = useState(() => openingMonth(grid));
  const choices = hasBefore ? [BEFORE, ...grid.months] : grid.months;
  const shownMonth = month && choices.includes(month) ? month : openingMonth(grid);
  const filtering = filters.q.trim() !== '' || filters.lateOnly || filters.unpaid !== '';
  const level = levels.find((l) => l.id === place.level);
  const go = (next: Partial<GridPlace>) =>
    router.replace(pageHref('/payments', gridParams(establishmentId, { ...place, ...next }), 0), {
      scroll: false,
    });
  const classOf = (studentId: string) => {
    const id = students.find((s) => s.student.id === studentId)?.schoolClassId;
    return grid.classes.find((c) => c.id === id)?.name ?? null;
  };

  return (
    <div className="flex flex-col gap-4">
      {readOnly && (
        <Notice role="note" testId={SUSPENDED_ID}>
          {t('grid.readOnly')}
        </Notice>
      )}
      <ListPanel testId="grid-card">
        <div
          role="search"
          className="grid grid-cols-2 items-end gap-4 md:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]"
        >
          <FieldSelect
            id="grid-level"
            label={t('grid.level')}
            value={place.level ?? ''}
            disabled={!hydrated}
            onValueChange={(id) => go({ level: id, schoolClass: undefined })}
            options={levels.map((l) => ({
              value: l.id,
              label: locale === 'ar' ? l.labelAr : l.labelFr,
            }))}
            data-testid="grid-level"
          />
          <FieldSelect
            id="grid-class"
            label={t('grid.class')}
            value={place.schoolClass ?? ''}
            disabled={!hydrated}
            placeholder={t('grid.allClasses')}
            onValueChange={(id) => go({ schoolClass: id || undefined })}
            options={(level?.classes ?? []).map((c) => ({ value: c.id, label: c.label }))}
            data-testid="grid-class-filter"
          />
          <Button
            type="button"
            variant="outline"
            className="col-span-2 md:hidden"
            aria-expanded={unfolded}
            aria-controls="grid-filters"
            disabled={!hydrated}
            onClick={() => setUnfolded((o) => !o)}
            data-testid="grid-filters-toggle"
          >
            <SlidersHorizontalIcon data-icon="inline-start" />
            {tp('list.filters')}
          </Button>
          <div
            id="grid-filters"
            className={cn(
              'col-span-2 grid-cols-2 items-end gap-3 md:contents',
              unfolded ? 'grid' : 'hidden',
            )}
          >
            {years.length > 1 && (
              <FieldSelect
                id="grid-year"
                label={t('grid.year')}
                value={place.year ?? ''}
                disabled={!hydrated}
                onValueChange={(id) => go({ year: id, level: undefined, schoolClass: undefined })}
                options={years.map((y) => ({ value: y.id, label: y.label }))}
                data-testid="grid-year"
              />
            )}
            <MoneyField
              id="grid-search"
              type="search"
              dir="auto"
              label={t('grid.student')}
              value={filters.q}
              disabled={!hydrated}
              placeholder={t('grid.studentPlaceholder')}
              maxLength={100}
              onValueChange={(q) => setFilters((f) => ({ ...f, q }))}
            />
            <FieldSelect
              id="grid-unpaid"
              label={t('grid.unpaid')}
              value={filters.unpaid}
              disabled={!hydrated}
              placeholder={t('grid.anyMonth')}
              onValueChange={(unpaid) => setFilters((f) => ({ ...f, unpaid }))}
              options={grid.months.map((m) => ({ value: m, label: monthText(m) }))}
              data-testid="grid-unpaid"
            />
            <Button
              type="button"
              variant={filters.lateOnly ? 'secondary' : 'outline'}
              aria-pressed={filters.lateOnly}
              disabled={!hydrated}
              className="max-md:h-11"
              onClick={() => setFilters((f) => ({ ...f, lateOnly: !f.lateOnly }))}
              data-testid="grid-late-only"
            >
              {/* No room for it beside five fields. */}
              <CircleAlertIcon data-icon="inline-start" className="lg:max-2xl:hidden" />
              {t('grid.lateOnly')}
            </Button>
          </div>
          {!readOnly && (
            <div className="max-md:col-span-2">
              <FieldDate
                id="grid-date"
                data-testid="grid-date"
                label={t('grid.date')}
                min={grid.earliestPaymentDate}
                max={today}
                value={date}
                disabled={!hydrated}
                onValueChange={(next) => {
                  setDate(next);
                  setAsked(null);
                }}
                onBlur={() => setAsked(date)}
                errorMessage={asked !== null && dateCode ? errorText(dateCode) : undefined}
              />
            </div>
          )}
        </div>
        <Help />
        {students.length > 0 && !shownMonth ? (
          <div className="border-t">
            <Centered
              title={t('empty.planTitle')}
              description={t('grid.nothingCharged')}
              testId="grid-not-charged"
            >
              {leads && <OpenPlan />}
            </Centered>
          </div>
        ) : students.length === 0 || !shownMonth ? (
          <div className="border-t">
            <Centered
              title={t('grid.empty')}
              description={t('grid.emptyBody')}
              testId="grid-empty"
            />
          </div>
        ) : groups.length === 0 ? (
          <div className="border-t">
            <Centered title={t('grid.noResult')} testId="grid-no-result">
              {filtering && (
                <Button
                  variant="outline"
                  onClick={() => setFilters(NO_FILTERS)}
                  data-testid="grid-clear"
                >
                  {t('grid.clear')}
                </Button>
              )}
            </Centered>
          </div>
        ) : (
          <>
            {wide !== false && (
              <div className={cn(SHEET, 'max-xl:hidden')}>
                <GridTable
                  groups={groups}
                  months={grid.months}
                  currentMonth={grid.currentMonth}
                  yearLabel={grid.academicYearLabel}
                  hasBefore={hasBefore}
                  handlers={handlers}
                />
              </div>
            )}
            {wide !== true && (
              <div className={cn(SHEET, 'xl:hidden')}>
                <GridCards
                  groups={groups}
                  months={grid.months}
                  currentMonth={grid.currentMonth}
                  month={shownMonth}
                  onMonth={setMonth}
                  yearLabel={grid.academicYearLabel}
                  hasBefore={hasBefore}
                  handlers={handlers}
                />
              </div>
            )}
          </>
        )}
      </ListPanel>
      <BoxLegend />
      {message && (
        <ResultToast
          key={message.id}
          tone={message.tone}
          text={message.text}
          trigger={message.id}
          duration={message.click || message.paymentId ? SAVED_MS : undefined}
          testId={message.tone === 'success' ? SAVED : 'grid-failed'}
          action={
            (message.click || message.paymentId) && (
              <ToastButtons
                establishmentId={establishmentId}
                paymentId={message.click?.paymentId ?? message.paymentId!}
                undoing={undoing}
                onUndo={message.click ? () => void undo(message.click!) : undefined}
              />
            )
          }
        />
      )}
      {target && (
        <MonthWindow
          tenantId={tenantId}
          establishmentId={establishmentId}
          academicYearId={grid.academicYearId}
          yearLabel={grid.academicYearLabel}
          target={target}
          className={classOf(target.studentId)}
          paymentDate={dateCode ? today : date}
          today={today}
          readOnly={readOnly}
          canChangeStatus={canChangeStatus}
          actions={actions}
          onClose={() => setTarget(null)}
          onDone={(result) => {
            keep(target.studentId);
            setTarget(null);
            clicks.refresh();
            say({ tone: 'success', ...result });
          }}
        />
      )}
    </div>
  );
}

/** What the two places of a box do; open until "J'ai compris" (README, choice 13). */
function Help() {
  const t = useTranslations('tracking');
  const hydrated = useHydrated();
  const [chosen, setChosen] = useState<boolean | null>(null);
  let first = false;
  if (hydrated && chosen === null) {
    try {
      first = localStorage.getItem(HELP) === null;
    } catch {
      // Private mode: the help stays behind its button.
    }
  }
  const open = chosen ?? first;
  const close = () => {
    setChosen(false);
    try {
      localStorage.setItem(HELP, '1');
    } catch {
      // Shown again at the next visit.
    }
  };
  return (
    <div className="flex items-start gap-3 text-sm" data-testid="grid-help">
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label={t('grid.help')}
        aria-expanded={open}
        disabled={!hydrated}
        onClick={() => (open ? close() : setChosen(true))}
        className="shrink-0 rounded-full max-md:size-11"
        data-testid="grid-help-toggle"
      >
        ?
      </Button>
      {open && (
        <div className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-info/10 px-3 py-1.5">
          <p className="min-w-0 flex-1 basis-72">
            {t.rich('grid.helpText', { b: (chunks) => <strong>{chunks}</strong> })}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={close}
            data-testid="grid-help-ok"
          >
            {t('grid.helpOk')}
          </Button>
        </div>
      )}
    </div>
  );
}

function ToastButtons({
  establishmentId,
  paymentId,
  undoing,
  onUndo,
}: {
  establishmentId: string;
  paymentId: string;
  undoing: boolean;
  onUndo?: () => void;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale();
  const open = useOpenReceipt({ establishmentId, paymentId }, false);
  return (
    <span className="flex flex-wrap gap-2">
      {onUndo && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-md:h-11"
          disabled={undoing}
          onClick={onUndo}
          data-testid="grid-undo"
        >
          <Undo2Icon data-icon="inline-start" className="rtl:-scale-x-100" />
          {t('toast.undo')}
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="max-md:h-11"
        onClick={() => open(locale === 'ar' ? 'ar' : 'fr')}
        data-testid="grid-print"
      >
        <PrinterIcon data-icon="inline-start" />
        {t('toast.print')}
      </Button>
    </span>
  );
}
