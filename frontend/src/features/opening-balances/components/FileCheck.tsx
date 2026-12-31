'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useMemo, useState, useTransition } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Notice } from '@/components/Notice';
import { SearchInput } from '@/components/SearchInput';
import { Section } from '@/components/Section';
import { Button } from '@/components/ui/button';
import { monthName } from '@/features/fees/plan';
import { amountText } from '@/features/payments/format';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { displayName } from '@/features/students/names';
import type { saveOpeningBalances } from '../actions';
import {
  doubles,
  type Draft,
  figuresOf,
  type Group,
  groupOf,
  type Line,
  problemsOf,
  resultOf,
  todosOf,
  toSave,
} from '../draft';
import { CheckLine } from './CheckLine';
import { FileFigures } from './FileFigures';
import type { FileReport } from './FileSaved';

const PAGE = 30;

export const lineId = (line: Line) => `opening-row-${line.number}`;

/** The name in the file: in the language of the page when the student is known. */
export function useLineName() {
  const locale = useLocale();
  const t = useTranslations('openingBalances');
  return (line: Line): string =>
    (line.student ? displayName(line.student, locale).text : line.name) ||
    t('check.line', { n: line.number });
}

/**
 * Second step (AC-27 to AC-30): what to correct, the empty lines, the balances already there, then what is
 * ready. "Enregistrer" is never closed because something is missing: a click shows what.
 */
export function FileCheck({
  tenantId,
  draft,
  isOwner,
  action,
  onChange,
  onBack,
  onSaved,
}: {
  tenantId: string;
  draft: Draft;
  isOwner: boolean;
  action: typeof saveOpeningBalances;
  onChange: (update: (d: Draft) => Draft) => void;
  onBack: () => void;
  onSaved: (report: FileReport) => void;
}) {
  const t = useTranslations('openingBalances');
  const locale = useLocale();
  const nameOf = useLineName();
  const { lines } = draft;
  const twice = useMemo(() => doubles(lines), [lines]);
  const todos = useMemo(() => todosOf(lines), [lines]);
  const [asked, setAsked] = useState(false);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState<Partial<Record<Group, number>>>({});
  const [failure, setFailure] = useState<{ code?: string } | null>(null);
  const [refused, setRefused] = useState<readonly Line[]>([]);
  const [pending, startTransition] = useTransition();
  /** A line corrected here stays under "À corriger" until the page is opened again. */
  const [pinned] = useState(
    () => new Set(lines.filter((l) => groupOf(l, twice) === 'fix').map((l) => l.number)),
  );

  const place = (line: Line): Group => {
    const group = groupOf(line, twice);
    return pinned.has(line.number) && (group === 'ready' || group === 'leftOut') ? 'fix' : group;
  };
  const groups: Record<Group, Line[]> = {
    fix: [],
    empty: [],
    existing: [],
    ready: [],
    leftOut: [],
  };
  for (const line of lines) groups[place(line)].push(line);
  const wanted = q.trim().toLocaleLowerCase();
  const ready = wanted
    ? groups.ready.filter((l) =>
        `${nameOf(l)} ${l.name} ${l.matricule}`.toLocaleLowerCase().includes(wanted),
      )
    : groups.ready;

  const patch = (number: number, changes: Partial<Line>) => {
    setFailure(null);
    setRefused([]);
    onChange((d) => ({
      ...d,
      lines: d.lines.map((l) => (l.number === number ? { ...l, ...changes } : l)),
    }));
  };

  function save() {
    setFailure(null);
    if (todos.length > 0) {
      setAsked(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const rows = toSave(lines);
    const report = (): FileReport => {
      const figures = figuresOf(lines);
      const sent = new Set(rows.map((r) => r.line.number));
      return {
        saved: rows.length,
        owed: rows.flatMap(({ row }) => (row.kind === 'OWED' && row.amount ? [row.amount] : [])),
        ahead: rows.flatMap(({ row }) =>
          row.kind === 'PAID_AHEAD' && row.amount ? [row.amount] : [],
        ),
        upToDate: figures.upToDate,
        left: lines
          .filter((l) => l.leftOut || (groupOf(l, twice) === 'existing' && !sent.has(l.number)))
          .map((l) => ({
            number: l.number,
            name: nameOf(l),
            matricule: l.matricule,
            why: !l.leftOut
              ? 'KEPT'
              : (problemsOf({ ...l, leftOut: false, nameOk: false }, twice)[0] ?? 'LEFT'),
            known: !!l.student,
            current: l.current ?? null,
          })),
      };
    };
    if (rows.length === 0) return onSaved(report());
    startTransition(async () => {
      const result = await action({
        tenantId,
        establishmentId: draft.establishmentId,
        source: 'EXCEL',
        rows: rows.map(({ row }) => ({
          studentId: row.studentId,
          version: row.version ?? null,
          kind: row.kind ?? null,
          amount: row.amount ?? null,
        })),
      });
      if (result.ok) return onSaved(report());
      setRefused(
        Object.keys(result.fieldErrors ?? {}).flatMap((field) => {
          const at = /^rows\[(\d+)]/.exec(field);
          return at ? [rows[Number(at[1])].line] : [];
        }),
      );
      setFailure({ code: result.code ?? 'request.invalid' });
    });
  }

  const block = (group: Group, items: readonly Line[], extra?: ReactNode) => {
    const total = groups[group].length;
    if (total === 0) return null;
    const limit = shown[group] ?? PAGE;
    return (
      <Section
        key={group}
        title={t(`check.group.${group}`, { n: total })}
        description={t(`check.help.${group}`)}
        actions={extra}
        testId={`opening-group-${group}`}
      >
        <ul className="divide-y border-y">
          {items.slice(0, limit).map((line) => (
            <CheckLine
              key={line.number}
              line={line}
              group={group}
              problems={problemsOf(line, twice)}
              result={resultOf(line)}
              firstMonth={draft.firstMonth}
              disabled={pending}
              onPatch={(changes) => patch(line.number, changes)}
            />
          ))}
        </ul>
        {items.length === 0 && <EmptyState title={t('check.notFound')} />}
        {items.length > limit && (
          <Button
            variant="outline"
            className="self-center"
            onClick={() => setShown((s) => ({ ...s, [group]: limit + 100 }))}
            data-testid={`opening-more-${group}`}
          >
            {t('check.more', { n: items.length - limit })}
          </Button>
        )}
      </Section>
    );
  };

  return (
    <div className="flex flex-col gap-8" data-testid="opening-check">
      <p className="text-muted-foreground">
        <bdi className="font-medium text-foreground">{draft.fileName}</bdi>{' '}
        {t('check.nothingSaved', { n: lines.length })}
      </p>
      {asked && todos.length > 0 && (
        <Notice
          tone="destructive"
          role="alert"
          title={t('check.todoTitle', { n: todos.length })}
          testId="opening-todos"
        >
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            {todos.slice(0, 12).map(({ line, what }) => (
              <li key={line.number}>
                <a href={`#${lineId(line)}`} className="text-link">
                  {t('check.todo', { name: nameOf(line), what: t(`check.what.${what}`) })}
                </a>
              </li>
            ))}
            {todos.length > 12 && <li>{t('check.todoMore', { n: todos.length - 12 })}</li>}
          </ul>
        </Notice>
      )}
      {failure && (
        <ActionErrorMessage code={failure.code} trigger={failure} testId="opening-file-failure" />
      )}
      {refused.length > 0 && (
        <Notice
          tone="destructive"
          role="alert"
          title={t(failure?.code === 'payment.refunded' ? 'check.refunded' : 'check.changed')}
          testId="opening-refused"
        >
          {refused.slice(0, 12).map(nameOf).join(' · ')}
        </Notice>
      )}
      <FileFigures {...figuresOf(lines)} open={todos.length} isOwner={isOwner} />

      {block('fix', groups.fix)}
      {block(
        'empty',
        groups.empty,
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            onChange((d) => ({
              ...d,
              lines: d.lines.map((l) =>
                groupOf(l, twice) === 'empty' ? { ...l, answer: 'UP_TO_DATE' } : l,
              ),
            }))
          }
          data-testid="opening-all-up-to-date"
        >
          {t('check.allUpToDate')}
        </Button>,
      )}
      {block('existing', groups.existing)}
      {block(
        'ready',
        ready,
        groups.ready.length > 10 && (
          <SearchInput
            className="w-full sm:w-64"
            aria-label={t('check.search')}
            placeholder={t('check.search')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            data-testid="opening-search"
          />
        ),
      )}
      {block('leftOut', groups.leftOut)}
      <p className="text-sm text-muted-foreground">
        {t('check.formula', {
          month: monthName(draft.firstMonth, locale),
          example: amountText('280.000'),
        })}
      </p>

      <div className="sticky bottom-0 z-10 -mx-(--page-x) flex flex-wrap items-center justify-between gap-3 border-t bg-background px-(--page-x) py-3">
        <p
          role="status"
          className={todos.length > 0 ? 'font-medium text-warning' : 'font-medium'}
          data-testid="opening-file-left"
        >
          {todos.length > 0
            ? t('check.left', { n: todos.length })
            : t('check.canSave', { n: toSave(lines).length })}
        </p>
        <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
          <Button
            variant="outline"
            disabled={pending}
            onClick={onBack}
            data-testid="opening-other-file"
          >
            {t('check.otherFile')}
          </Button>
          <Button disabled={pending} onClick={save} data-testid="opening-file-save">
            {pending ? t('saving') : t('save')}
          </Button>
        </div>
      </div>
    </div>
  );
}
