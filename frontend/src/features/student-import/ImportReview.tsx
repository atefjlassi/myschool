'use client';

import { ResultToast } from '@/components/ResultToast';
import { useTranslations } from 'next-intl';
import { type ReactNode, useMemo, useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { WarningCallout } from '@/components/WarningCallout';
import { isOverCapacity, usePlacementData } from '@/features/enrollment/components/PlacementFields';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { ConfirmDialog } from '@/features/students/components/ConfirmDialog';
import { ListCard } from '@/features/students/components/ListTabs';
import { normalizePhone } from '@/features/students/phone';
import { cn } from '@/lib/utils';
import { FamilyRows } from './FamilyRows';
import {
  type Draft,
  familiesOf,
  isIncluded,
  markChanged,
  needsCheck,
  problemsOf,
  requestOf,
  type Row,
  rowFromIgnored,
  suggestionsFor,
  withoutPhone,
} from './model';
import { CheckRow, IgnoredRow, PhoneRow } from './rows';
import type { ImportFailure, KnownFamily } from './types';

const TABS = ['check', 'noPhone', 'families', 'all', 'ignored'] as const;
type Tab = (typeof TABS)[number];
const PAGE = 30;

/**
 * Second step (F-109 AC-3…AC-10): what was read, by what needs attention. Corrections stay in the
 * browser; "Enregistrer" sends everything at once.
 */
export function ImportReview({
  draft,
  onChange,
  onBack,
  onSaved,
}: {
  draft: Draft;
  onChange: (update: (d: Draft) => Draft) => void;
  onBack: () => void;
  onSaved: (importId: string) => void;
}) {
  const t = useTranslations('import');
  const { rows } = draft;
  const check = useMemo(() => rows.filter(needsCheck), [rows]);
  const noPhone = useMemo(() => rows.filter(withoutPhone), [rows]);
  const families = useMemo(() => familiesOf(rows), [rows]);
  const suggestions = useMemo(() => suggestionsFor(rows), [rows]);
  const shared = families.filter((f) => f.rows.length > 1 || f.known);
  const included = rows.filter(isIncluded);
  const blocked = included.filter((r) => problemsOf(r).length > 0);
  const unsure = included.filter((r) => r.uncertain);
  const [tab, setTab] = useState<Tab>(check.length > 0 ? 'check' : 'families');
  /** Rows of the open tab when it was opened: a corrected line stays in sight until then. */
  const [pinned, setPinned] = useState<Set<number>>(
    () => new Set((check.length > 0 ? check : []).map((r) => r.number)),
  );
  const [shown, setShown] = useState(PAGE);
  const [confirming, setConfirming] = useState(false);
  const [showBlocked, setShowBlocked] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ImportFailure | null>(null);
  const [serverErrors, setServerErrors] = useState<Map<number, string[]>>(new Map());
  const [reloadKey, setReloadKey] = useState(0);
  const placement = usePlacementData(
    draft.levelId ? draft.establishmentId : null,
    undefined,
    reloadKey,
  ).data;
  const over = isOverCapacity(
    placement?.levels ?? [],
    draft.levelId,
    draft.classId,
    included.length,
  );

  const counts: Record<Tab, number> = {
    check: check.length,
    noPhone: noPhone.length,
    families: shared.length,
    all: rows.length,
    ignored: draft.ignored.length,
  };

  function open(next: Tab, source: readonly Row[] = rows) {
    setTab(next);
    setShown(PAGE);
    setPinned(
      new Set(
        (next === 'check'
          ? source.filter(needsCheck)
          : next === 'noPhone'
            ? source.filter(withoutPhone)
            : []
        ).map((r) => r.number),
      ),
    );
  }

  function patch(number: number, changes: Partial<Row>) {
    setServerErrors((m) => {
      if (!m.has(number)) return m;
      const next = new Map(m);
      next.delete(number);
      return next;
    });
    onChange((d) => ({
      ...d,
      rows: d.rows.map((r) => (r.number === number ? { ...r, ...changes } : r)),
    }));
  }

  /** A typed phone may belong to a family of the school (AC-8): asked as in the registration. */
  async function lookUp(row: Row, typed: string) {
    const phone = normalizePhone(typed);
    if (!phone || phone === row.knownPhone) return;
    try {
      const res = await fetch('/bff/family-lookups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const body = res.ok ? ((await res.json()) as { found: boolean; family?: KnownFamily }) : null;
      if (body?.found && body.family) patch(row.number, { known: body.family, knownPhone: phone });
    } catch {
      // The save checks again.
    }
  }

  function takeBack(line: Draft['ignored'][number]) {
    onChange((d) => ({
      ...d,
      ignored: d.ignored.filter((l) => l.number !== line.number),
      rows: [...d.rows, rowFromIgnored(line)].sort((a, b) => a.number - b.number),
    }));
  }

  function askToSave() {
    setFailure(null);
    if (blocked.length > 0) {
      setShowBlocked(true);
      open('check');
      return;
    }
    setConfirming(true);
  }

  async function save() {
    setPending(true);
    const { body, rowOf } = requestOf(draft, over);
    try {
      const res = await fetch('/bff/student-imports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ establishmentId: draft.establishmentId, request: body }),
      });
      const answer = (await res.json().catch(() => ({}))) as { id?: string } & ImportFailure;
      if (res.ok && answer.id) {
        onSaved(answer.id);
        return;
      }
      setConfirming(false);
      setFailure({ code: answer.code ?? 'server.error' });
      const errors = answer.fieldErrors ?? {};
      if (Object.keys(errors).length > 0) {
        const byRow = new Map<number, string[]>();
        for (const [path, code] of Object.entries(errors)) {
          const row = rowOf(path);
          if (row !== null) byRow.set(row, [...(byRow.get(row) ?? []), code]);
        }
        const marked = markChanged(rows, errors, rowOf);
        setServerErrors(byRow);
        onChange((d) => ({ ...d, rows: marked }));
        setTab('check');
        setShown(PAGE);
        setPinned(new Set([...marked.filter(needsCheck).map((r) => r.number), ...byRow.keys()]));
      }
      // Someone took the places since: show the class as it is now, then ask again.
      if (answer.code === 'class.overCapacity') setReloadKey((k) => k + 1);
    } catch {
      setConfirming(false);
      setFailure({ code: 'server.error' });
    } finally {
      setPending(false);
    }
  }

  const visible =
    tab === 'check'
      ? rows.filter((r) => pinned.has(r.number) || needsCheck(r))
      : tab === 'noPhone'
        ? rows.filter((r) => pinned.has(r.number) || withoutPhone(r))
        : rows;
  const total =
    tab === 'families' ? shared.length : tab === 'ignored' ? draft.ignored.length : visible.length;

  return (
    <div className="flex flex-col gap-6" data-testid="import-review">
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {(
          [
            ['students', included.length, false],
            ['families', families.length, false],
            ['check', check.length, true],
            ['noPhone', noPhone.length, true],
          ] as const
        ).map(([key, value, attention]) => (
          <Card key={key} className="flex-col-reverse justify-end gap-1 px-4">
            <dt className="text-sm text-muted-foreground">{t(`review.figure.${key}`)}</dt>
            <dd
              data-testid={`import-count-${key}`}
              className={cn(
                'text-2xl font-semibold tabular-nums',
                attention && value > 0 && 'text-warning',
              )}
            >
              {value}
            </dd>
          </Card>
        ))}
      </dl>

      {failure && (
        <ActionErrorMessage code={failure.code} trigger={failure} testId="import-error" />
      )}
      {showBlocked && blocked.length > 0 && (
        <ResultToast
          tone="destructive"
          text={t('review.blocked', { n: blocked.length })}
          testId="import-blocked"
        />
      )}

      <ListCard testId="import-card">
        <div
          role="group"
          aria-label={t('review.tabsLabel')}
          className="flex gap-1 overflow-x-auto border-b p-2"
        >
          {TABS.map((key) => (
            <Button
              key={key}
              variant={tab === key ? 'secondary' : 'ghost'}
              aria-pressed={tab === key}
              onClick={() => open(key)}
              data-testid={`import-tab-${key}`}
            >
              {t(`review.tab.${key}`)}
              <Badge
                variant={
                  (key === 'check' || key === 'noPhone') && counts[key] > 0 ? 'warning' : 'outline'
                }
                className="tabular-nums"
              >
                {counts[key]}
              </Badge>
            </Button>
          ))}
        </div>
        <p className="px-4 py-3 text-muted-foreground">{t(`review.help.${tab}`)}</p>
        {total === 0 && (
          <div className="border-t">
            <EmptyState title={t('review.nothing')} testId="import-tab-empty" />
          </div>
        )}
        <ul className="divide-y border-t">
          {tab === 'families'
            ? shared
                .slice(0, shown)
                .map((family) => (
                  <FamilyRows
                    key={family.key}
                    family={family}
                    onSeparate={(row) =>
                      patch(row.number, { separated: true, joined: null, known: null })
                    }
                  />
                ))
            : tab === 'ignored'
              ? draft.ignored
                  .slice(0, shown)
                  .map((line) => (
                    <IgnoredRow key={line.number} line={line} onTakeBack={() => takeBack(line)} />
                  ))
              : visible.slice(0, shown).map((row) =>
                  tab === 'noPhone' ? (
                    <PhoneRow
                      key={row.number}
                      row={row}
                      suggestion={suggestions.get(row.number) ?? null}
                      onPatch={(changes) => patch(row.number, changes)}
                      onPhone={(phone) => {
                        patch(row.number, { phone });
                        void lookUp(row, phone);
                      }}
                    />
                  ) : (
                    <CheckRow
                      key={row.number}
                      row={row}
                      errors={serverErrors.get(row.number) ?? []}
                      onPatch={(changes) => patch(row.number, changes)}
                      onPhone={(phone) => {
                        patch(row.number, { phone });
                        void lookUp(row, phone);
                      }}
                    />
                  ),
                )}
        </ul>
        {total > shown && (
          <div className="border-t px-4 py-3 text-center">
            <Button
              variant="outline"
              onClick={() => setShown((n) => n + PAGE)}
              data-testid="import-more"
            >
              {t('review.more', { n: total - shown })}
            </Button>
          </div>
        )}
      </ListCard>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t bg-background px-4 py-3 md:-mx-6 md:px-6">
        <p className="text-sm text-muted-foreground max-sm:hidden">{t('review.kept')}</p>
        <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
          <Button variant="outline" onClick={onBack} data-testid="import-back">
            {t('review.otherFile')}
          </Button>
          <Button disabled={included.length === 0} onClick={askToSave} data-testid="import-save">
            {t('review.save', { n: included.length })}
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        title={t('confirm.title', { n: included.length })}
        description={t('confirm.body')}
        confirmLabel={over ? t('confirm.saveOver') : t('confirm.save')}
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void save()}
        testId="import-confirm"
      >
        <dl className="divide-y">
          <Line label={t('confirm.newFamilies')}>{families.filter((f) => !f.known).length}</Line>
          <Line label={t('confirm.knownFamilies')}>{families.filter((f) => f.known).length}</Line>
          <Line label={t('confirm.leftOut')}>{rows.length - included.length}</Line>
          <Line label={t('confirm.class')}>
            {draft.levelId ? t('confirm.classChosen') : t('confirm.classLater')}
          </Line>
        </dl>
        {unsure.length > 0 && (
          <WarningCallout testId="import-unsure">
            {t('confirm.unsure', { n: unsure.length })}
          </WarningCallout>
        )}
        {over && <WarningCallout testId="import-over">{t('confirm.over')}</WarningCallout>}
      </ConfirmDialog>
    </div>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  );
}
