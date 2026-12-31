'use client';

import { FileSpreadsheetIcon, HistoryIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Facts } from '@/components/Facts';
import { LeavePageDialog } from '@/components/LeavePageDialog';
import { Notice } from '@/components/Notice';
import { PageHeader } from '@/components/PageHeader';
import { PageTitle } from '@/components/PageTitle';
import { ResultToast } from '@/components/ResultToast';
import { SelectInput } from '@/components/SelectInput';
import { Button, buttonVariants } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { useLeavePage } from '@/components/use-leave-page';
import { monthName, planHref } from '@/features/fees/plan';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { Link, useRouter } from '@/i18n/navigation';
import type { saveOpeningBalances } from '../actions';
import { NO_CLASS, openingBalancesHref, openingFileHref } from '../links';
import { errorOf, isChanged, rowOf, type Typed, typedOf } from '../typed';
import {
  MAX_EFFECTS,
  type OpeningBalanceEffect,
  type OpeningBalanceList,
  type OpeningBalanceRow,
  type OpeningBalanceStudent,
} from '../types';
import { HistoryDialog } from './HistoryDialog';
import { OpeningTrail } from './parts';
import { LINE_COLUMNS, StudentLine } from './StudentLine';

const keyOf = (row: OpeningBalanceRow) => `${row.studentId}/${row.kind}/${row.amount}`;

/** Asks what the typed amounts give once the user stops typing; an answer is kept for its amount. */
function useEffects(establishmentId: string, rows: readonly OpeningBalanceRow[]) {
  const [known, setKnown] = useState<ReadonlyMap<string, OpeningBalanceEffect>>(new Map());
  const missing = rows.filter((row) => !known.has(keyOf(row))).slice(0, MAX_EFFECTS);
  const question = missing.length > 0 ? JSON.stringify({ establishmentId, rows: missing }) : null;
  useEffect(() => {
    if (!question) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/bff/opening-balance-effects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: question,
          signal: controller.signal,
        });
        if (!res.ok) return;
        const effects = (await res.json()) as OpeningBalanceEffect[];
        const asked = (JSON.parse(question) as { rows: OpeningBalanceRow[] }).rows;
        setKnown((map) => {
          const next = new Map(map);
          asked.forEach((row, i) => next.set(keyOf(row), effects[i]));
          return next;
        });
      } catch {
        // Only a help: the save calculates again.
      }
    }, 500);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [question]);
  return (row: OpeningBalanceRow) => known.get(keyOf(row));
}

/**
 * "Soldes d'ouverture" of a class (F-110 AC-1 to AC-4, AC-10, AC-13; canvas "Main"): one amount at most for
 * each student. The bar with "Enregistrer" stays in sight; a mistake is said on the line, and the typed
 * values stay.
 */
export function OpeningBalancesView({
  tenantId,
  establishmentId,
  school,
  year,
  classId,
  list,
  action,
}: {
  tenantId: string;
  establishmentId: string;
  school: string;
  year: { id: string; label: string };
  /** A class, `none`, or null when nobody is enrolled. */
  classId: string | null;
  list: OpeningBalanceList;
  action: typeof saveOpeningBalances;
}) {
  const t = useTranslations('openingBalances');
  const locale = useLocale();
  const router = useRouter();
  const hydrated = useHydrated();
  /** Only the lines that were touched. */
  const [typed, setTyped] = useState<Record<string, Typed>>({});
  const [checked, setChecked] = useState(false);
  const [refused, setRefused] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<{ code?: string } | null>(null);
  const [saved, setSaved] = useState<{ n: number } | null>(null);
  const [history, setHistory] = useState(false);
  /** The class to open once the user agrees to lose what is typed. */
  const [next, setNext] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const { students } = list;
  const valueOf = (s: OpeningBalanceStudent) => typed[s.student.id] ?? typedOf(s.balance);
  const changed = students.filter((s) => isChanged(s, valueOf(s)));
  const wrong = changed.filter((s) => errorOf(valueOf(s)));
  const rows = useMemo(
    () => students.flatMap((s) => rowOf(s, typed[s.student.id] ?? typedOf(s.balance)) ?? []),
    [students, typed],
  );
  const effectOf = useEffects(establishmentId, rows);
  const leave = useLeavePage(changed.length > 0);
  const month = monthName(list.firstMonth ?? '', locale);
  const chosen = list.classes.find((c) => (c.schoolClassId ?? NO_CLASS) === classId);
  const nameOf = (c: (typeof list.classes)[number]) => c.name ?? t('noClass');
  const toFix = checked && wrong.length > 0;

  function type(id: string, value: Typed) {
    setSaved(null);
    setFailure(null);
    setRefused((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)));
    setTyped((all) => ({ ...all, [id]: value }));
  }

  function reset() {
    setTyped({});
    setRefused({});
    setFailure(null);
    setChecked(false);
  }

  function save() {
    setChecked(true);
    setFailure(null);
    if (wrong.length > 0) {
      const { id } = wrong[0].student;
      const field = errorOf(valueOf(wrong[0])) === 'ahead' ? 'ahead' : 'owed';
      document.getElementById(`opening-${id}-${field}`)?.focus();
      return;
    }
    if (rows.length === 0) return;
    startTransition(async () => {
      const result = await action({
        tenantId,
        establishmentId,
        source: 'MANUAL',
        rows: rows.map((r) => ({
          studentId: r.studentId,
          version: r.version ?? null,
          kind: r.kind ?? null,
          amount: r.amount ?? null,
        })),
      });
      if (result.ok) {
        reset();
        setSaved({ n: rows.length });
        router.refresh();
        return;
      }
      const byStudent: Record<string, string> = {};
      for (const [field, code] of Object.entries(result.fieldErrors ?? {})) {
        const at = /^rows\[(\d+)]/.exec(field);
        if (at) byStudent[rows[Number(at[1])].studentId] = code;
      }
      setRefused(byStudent);
      setFailure({ code: result.code ?? 'request.invalid' });
      // The balances of now, under what is typed.
      if (result.code === 'resource.conflict') router.refresh();
    });
  }

  const go = (id: string) => router.push(openingBalancesHref(establishmentId, id));

  return (
    <div className="flex flex-col gap-6" data-testid="opening-page">
      <PageHeader className="items-start">
        <div className="flex min-w-0 flex-col gap-3">
          <OpeningTrail
            planLink={planHref({ establishmentId, academicYearId: year.id })}
            current={t('title')}
          />
          <PageTitle testId="opening-title">{t('title')}</PageTitle>
          <p className="max-w-3xl">
            {t('help')} {t('empty')}
          </p>
          <Facts
            facts={[
              { key: 'school', label: t('school'), value: school },
              { key: 'year', label: t('year'), value: <bdi dir="ltr">{year.label}</bdi> },
              { key: 'start', label: t('start'), value: month },
            ]}
          />
        </div>
        <Link
          href={openingFileHref(establishmentId)}
          prefetch={false}
          className={buttonVariants({ variant: 'outline', className: 'max-sm:w-full' })}
          data-testid="opening-file-link"
        >
          <FileSpreadsheetIcon data-icon="inline-start" />
          {t('useFile')}
        </Link>
      </PageHeader>
      <Notice tone="info" role="note" title={t('cheques.title')}>
        {t('cheques.body')}
      </Notice>
      {saved && (
        <ResultToast
          tone="success"
          text={t('saved', { n: saved.n })}
          trigger={saved}
          testId="opening-saved"
        />
      )}
      {failure && (
        <ActionErrorMessage code={failure.code} trigger={failure} testId="opening-error" />
      )}

      {!classId ? (
        <EmptyState testId="opening-nobody" title={t('nobody')} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <SelectInput
              className="w-full sm:w-64"
              aria-label={t('class')}
              value={classId}
              disabled={!hydrated || pending}
              onValueChange={(id) => {
                if (id === classId) return;
                if (changed.length > 0) setNext(id);
                else go(id);
              }}
              options={list.classes.map((c) => ({
                value: c.schoolClassId ?? NO_CLASS,
                label: t('classOption', { name: nameOf(c), n: c.balances }),
              }))}
              data-testid="opening-class"
            />
            <p className="flex-1 text-muted-foreground" data-testid="opening-count">
              {t('count', { n: chosen?.students ?? 0, saved: chosen?.balances ?? 0 })}
            </p>
            <Button
              variant="ghost"
              disabled={!hydrated}
              onClick={() => setHistory(true)}
              data-testid="opening-history"
            >
              <HistoryIcon data-icon="inline-start" />
              {t('history.open')}
            </Button>
          </div>

          <div>
            {/* Each field has its own label: on a phone it is shown, here the columns say it. */}
            <div
              aria-hidden
              className={`hidden gap-4 border-b pb-2 text-muted-foreground md:grid ${LINE_COLUMNS}`}
            >
              <span>{t('student')}</span>
              <span>
                {t('owed')} <span className="block text-sm">{t('owedFor', { month })}</span>
              </span>
              <span>
                {t('ahead')} <span className="block text-sm">{t('aheadFor', { month })}</span>
              </span>
              <span>{t('gives')}</span>
            </div>
            {students.length === 0 && (
              <EmptyState testId="opening-empty-class" title={t('emptyClass')} />
            )}
            <ul className="divide-y">
              {students.map((s) => {
                const value = valueOf(s);
                const row = rowOf(s, value);
                return (
                  <StudentLine
                    key={s.student.id}
                    row={s}
                    value={value}
                    disabled={!hydrated || pending}
                    month={month}
                    mistake={checked ? errorOf(value) : null}
                    refusal={refused[s.student.id] ?? null}
                    onType={(v) => type(s.student.id, v)}
                    typedRow={row}
                    typedEffect={row ? effectOf(row) : undefined}
                  />
                );
              })}
            </ul>
          </div>

          <div
            className="sticky bottom-0 z-10 -mx-(--page-x) flex flex-wrap items-center justify-between gap-3 border-t bg-background px-(--page-x) py-3"
            data-testid="opening-bar"
          >
            <p
              role={toFix ? 'alert' : 'status'}
              className={toFix ? 'text-destructive' : 'font-medium'}
              data-testid="opening-changes"
            >
              {toFix
                ? t('toFix', { n: wrong.length })
                : checked && changed.length === 0
                  ? t('nothing')
                  : t('changes', { n: changed.length })}
            </p>
            <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
              <Button
                variant="outline"
                disabled={!hydrated || pending || changed.length === 0}
                onClick={reset}
                data-testid="opening-cancel"
              >
                {t('cancel')}
              </Button>
              <Button disabled={!hydrated || pending} onClick={save} data-testid="opening-save">
                {pending ? t('saving') : t('save')}
              </Button>
            </div>
          </div>
        </>
      )}

      {history && classId && (
        <HistoryDialog
          establishmentId={establishmentId}
          classId={classId}
          title={chosen ? nameOf(chosen) : ''}
          onClose={() => setHistory(false)}
        />
      )}
      <LeavePageDialog
        open={leave.asking || next !== null}
        onStay={() => {
          setNext(null);
          leave.stay();
        }}
        onLeave={() => {
          if (next === null) return leave.leave();
          leave.release();
          reset();
          setNext(null);
          go(next);
        }}
      />
    </div>
  );
}
