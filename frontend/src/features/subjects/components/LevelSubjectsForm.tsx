'use client';

import {
  ChevronDownIcon,
  ChevronUpIcon,
  PencilIcon,
  PlusIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useRef, useState, useTransition } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Facts } from '@/components/Facts';
import { FormFeedback } from '@/components/FormFeedback';
import { LeavePageDialog } from '@/components/LeavePageDialog';
import { Notice } from '@/components/Notice';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { PageTitle } from '@/components/PageTitle';
import { RecordHeader } from '@/components/RecordHeader';
import { ResultToast } from '@/components/ResultToast';
import { TableFrame } from '@/components/TableFrame';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useHydrated } from '@/components/use-hydrated';
import { useLeavePage } from '@/components/use-leave-page';
import { LevelDisc } from '@/features/enrollment/components/LevelDisc';
import { label } from '@/features/setup/catalog-label';
import type { ActionFailure } from '@/features/setup/types';
import { cn } from '@/lib/utils';
import type {
  createSubject,
  readLevelSubjects,
  renameSubject,
  saveLevelSubjects,
  subjectTeachers,
} from '../actions';
import { subjectsHref } from '../hrefs';
import {
  cameBack,
  changeCount,
  changedRows,
  differences,
  inputOf,
  isMissing,
  isWrong,
  moved,
  newRow,
  onTopOf,
  type Row,
  rowsOf,
  totalOf,
} from '../level-form';
import { subjectName } from '../names';
import type { LevelPath, LevelSubjects, ReadOnly, Subject } from '../types';
import { StateBadge, SubjectName } from './bits';
import { ConflictDialog, WithdrawDialog } from './LevelQuestions';
import { AddSubjectDialog, RenameSubjectDialog } from './SubjectDialog';

export type LevelActions = {
  save: typeof saveLevelSubjects;
  read: typeof readLevelSubjects;
  teachersOf: typeof subjectTeachers;
  create: typeof createSubject;
  rename: typeof renameSubject;
};

type Window =
  | { kind: 'add' }
  | { kind: 'rename'; subject: Subject }
  | { kind: 'withdraw'; row: Row & { id: string } }
  | { kind: 'conflict'; fresh: LevelSubjects };

const fieldId = (subjectId: string) => `coefficient-${subjectId}`;

/** Subjects of one level (F-201 AC-4 to AC-12): one list, saved as a whole. */
export function LevelSubjectsForm({
  tenantId,
  path,
  schoolName,
  initial,
  schoolSubjects,
  readOnly,
  actions,
}: {
  tenantId: string;
  path: LevelPath;
  schoolName: string;
  initial: LevelSubjects;
  schoolSubjects: readonly Subject[];
  readOnly: ReadOnly;
  actions: LevelActions;
}) {
  const t = useTranslations('subjects');
  const tSettings = useTranslations('settings');
  const locale = useLocale();
  const hydrated = useHydrated();
  /** What is saved, as far as this page knows. */
  const [base, setBase] = useState(initial);
  const [rows, setRows] = useState(() => rowsOf(initial));
  const [subjects, setSubjects] = useState(schoolSubjects);
  const [open, setOpen] = useState<Window | null>(null);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [saved, setSaved] = useState(false);
  const [renamed, setRenamed] = useState<object | null>(null);
  const [spoken, setSpoken] = useState('');
  const [pending, startTransition] = useTransition();
  const focusNext = useRef<string | null>(null);

  const changed = changedRows(base, rows);
  const count = changeCount(base, rows);
  const wrong = rows.filter(isWrong);
  const kept = rows.filter((r) => !r.gone);
  const missing = kept.filter(isMissing).length;
  const leaving = useLeavePage(count > 0);
  const levelLabel = label(base.level, locale);
  const canChange = !readOnly;

  useEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = null;
  });

  function show(level: LevelSubjects) {
    setBase(level);
    setRows(rowsOf(level));
  }
  const edit = (subjectId: string, change: Partial<Row>) => {
    setSaved(false);
    setRows((all) => all.map((r) => (r.subjectId === subjectId ? { ...r, ...change } : r)));
  };

  function move(row: Row, step: -1 | 1) {
    const next = moved(rows, row.subjectId, step);
    const place = next.findIndex((r) => r.subjectId === row.subjectId);
    const atEnd = step === -1 ? place === 0 : place === next.length - 1;
    // The button that was used may be the one that stops working.
    focusNext.current = `${(step === -1) === atEnd ? 'down' : 'up'}-${row.subjectId}`;
    setRows(next);
    setSaved(false);
    setSpoken(
      t('table.place', { name: subjectName(row.names, locale), n: place + 1, total: next.length }),
    );
  }

  function takeOut(row: Row) {
    if (!row.id) setRows((all) => all.filter((r) => r.subjectId !== row.subjectId));
    else if (row.teachers > 0) setOpen({ kind: 'withdraw', row: { ...row, id: row.id } });
    else edit(row.subjectId, { gone: true });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || count === 0) return;
    setSaved(false);
    if (wrong.length > 0) {
      setFailure({ ok: false, fieldErrors: { coefficient: 'coefficient.outOfRange' } });
      document.getElementById(fieldId(wrong[0].subjectId))?.focus();
      return;
    }
    startTransition(async () => {
      const result = await actions.save(tenantId, path, inputOf(base.version, rows));
      if (result.ok) {
        setFailure(null);
        show(result.data);
        setSaved(true);
        return;
      }
      if (result.code === 'resource.conflict' || result.code === 'subject.inUse') {
        // Somebody saved, or gave a subject to a teacher, in the meantime.
        const now = await actions.read(tenantId, path);
        if (now.ok) {
          setFailure(result.code === 'subject.inUse' ? result : null);
          if (result.code === 'subject.inUse') {
            // Ask again for the subjects that a teacher has now.
            setBase(now.data);
            setRows((mine) => onTopOf(now.data, mine));
          } else setOpen({ kind: 'conflict', fresh: now.data });
          return;
        }
      }
      setFailure(result);
    });
  }

  function undo() {
    setFailure(null);
    setRows(rowsOf(base));
  }

  const facts = [
    {
      key: 'count',
      label: t('fact.subjects'),
      value: <span className="tabular-nums">{kept.length}</span>,
    },
    {
      key: 'total',
      label: t('fact.total'),
      value: (
        <span>
          <bdi dir="ltr" className="tabular-nums">
            {totalOf(rows)}
          </bdi>
          {missing > 0 && ` ${t('fact.soFar')}`}
        </span>
      ),
    },
    {
      key: 'state',
      label: t('fact.state'),
      value: (
        <StateBadge
          state={kept.length === 0 ? 'EMPTY' : missing > 0 ? 'INCOMPLETE' : 'COMPLETE'}
          missing={missing}
        />
      ),
    },
    ...(base.classNames.length > 0
      ? [
          {
            key: 'classes',
            label: t('fact.classes'),
            value: <bdi dir="ltr">{base.classNames.join(', ')}</bdi>,
          },
        ]
      : []),
    {
      key: 'year',
      label: t('fact.year'),
      value: <bdi dir="ltr">{base.academicYearLabel}</bdi>,
    },
  ];

  return (
    <>
      <form
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-6"
        data-testid="level-subjects-form"
      >
        <RecordHeader
          breadcrumb={
            <PageBreadcrumb
              parents={[
                { href: '/settings/establishments', label: tSettings('establishments') },
                {
                  href: `/settings/establishments/${path.establishmentId}`,
                  label: <bdi>{schoolName}</bdi>,
                },
                {
                  href: subjectsHref(path.establishmentId, path.academicYearId),
                  label: t('title'),
                  testId: 'level-subjects-back',
                },
              ]}
              current={levelLabel}
            />
          }
          mark={
            <LevelDisc level={base.level.shortCode} large>
              {base.level.shortCode}
            </LevelDisc>
          }
          title={<PageTitle testId="level-subjects-title">{levelLabel}</PageTitle>}
          facts={<Facts facts={facts} testId="level-subjects-facts" />}
          actions={
            canChange && (
              <Button
                type="button"
                disabled={!hydrated}
                className="max-md:min-h-11"
                onClick={() => setOpen({ kind: 'add' })}
                data-testid="add-subject"
              >
                <PlusIcon data-icon="inline-start" aria-hidden />
                {t('add.title')}
              </Button>
            )
          }
        />
        {readOnly && (
          <Notice
            tone={readOnly === 'suspended' ? 'warning' : 'info'}
            role="note"
            testId="subjects-read-only"
          >
            {t(`readOnly.${readOnly}`)}
          </Notice>
        )}
        {canChange && missing > 0 && (
          <Notice tone="warning" role="note" testId="level-subjects-missing">
            {t('missingHelp')}
          </Notice>
        )}
        {rows.length === 0 ? (
          <EmptyState
            testId="level-subjects-empty"
            title={t('noSubject')}
            description={canChange ? t('emptyHelp') : undefined}
          />
        ) : (
          <>
            <p className="text-muted-foreground">{t('orderHelp')}</p>
            <TableFrame>
              <Table data-testid="level-subjects-table">
                <TableHeader className="max-md:sr-only">
                  <TableRow>
                    <TableHead>{t('table.subject')}</TableHead>
                    <TableHead className="w-44">{t('table.counted')}</TableHead>
                    <TableHead className="w-60">{t('table.coefficient')}</TableHead>
                    {canChange && (
                      <>
                        <TableHead className="w-24">{t('table.order')}</TableHead>
                        <TableHead className="w-28">{t('table.action')}</TableHead>
                      </>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row, i) => (
                    <SubjectRow
                      key={row.subjectId}
                      row={row}
                      first={i === 0}
                      last={i === rows.length - 1}
                      changed={changed.has(row.subjectId)}
                      canChange={canChange}
                      disabled={!hydrated || pending}
                      onEdit={(change) => edit(row.subjectId, change)}
                      onMove={(step) => move(row, step)}
                      onTakeOut={() => takeOut(row)}
                      onRename={() => {
                        const subject = subjects.find((s) => s.id === row.subjectId);
                        if (subject) setOpen({ kind: 'rename', subject });
                      }}
                    />
                  ))}
                </TableBody>
              </Table>
            </TableFrame>
          </>
        )}
        <span role="status" className="sr-only">
          {spoken}
        </span>
        {count > 0 && (
          <div
            className="sticky bottom-0 z-10 -mx-(--page-x) flex flex-wrap items-center justify-between gap-3 border-t bg-background px-(--page-x) py-3"
            data-testid="unsaved-bar"
          >
            <span className="flex min-w-0 flex-1 basis-60 flex-wrap items-center gap-x-3 gap-y-1 font-medium">
              <span role="status" className="flex items-center gap-2 text-warning">
                <TriangleAlertIcon aria-hidden className="size-4 shrink-0" />
                {t('unsavedCount', { n: count })}
              </span>
              {wrong.length > 0 && (
                <span className="text-destructive">
                  {t('toFix')}{' '}
                  {wrong.map((r) => (
                    <Button
                      key={r.subjectId}
                      type="button"
                      variant="link"
                      className="h-auto min-h-6 px-1 text-destructive underline underline-offset-4"
                      onClick={() => document.getElementById(fieldId(r.subjectId))?.focus()}
                      data-testid="fix-link"
                    >
                      {subjectName(r.names, locale)}
                    </Button>
                  ))}
                </span>
              )}
            </span>
            <span className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
              <Button
                type="button"
                variant="outline"
                className="max-md:min-h-11"
                disabled={pending}
                onClick={undo}
                data-testid="level-subjects-undo"
              >
                {t('cancel')}
              </Button>
              <Button
                type="submit"
                className="max-md:min-h-11"
                disabled={pending}
                data-testid="level-subjects-save"
              >
                {pending ? t('saving') : t('save')}
              </Button>
            </span>
          </div>
        )}
        <FormFeedback failure={failure} saved={saved} testId="level-subjects" />
        {renamed && (
          <ResultToast
            tone="success"
            text={t('rename.done')}
            trigger={renamed}
            testId="subject-renamed"
          />
        )}
      </form>
      {/* Outside the form: React also sends the submit of a window to the form around it. */}
      {open?.kind === 'add' && (
        <AddSubjectDialog
          tenantId={tenantId}
          establishmentId={path.establishmentId}
          levelLabel={levelLabel}
          available={subjects.filter((s) => !rows.some((r) => r.subjectId === s.id))}
          create={actions.create}
          onAdd={(subject, counted, created) => {
            if (created) setSubjects((all) => [...all, subject]);
            setRows((all) => [...all, newRow(subject.id, subject, counted)]);
            setSaved(false);
            setOpen(null);
            if (counted) focusNext.current = fieldId(subject.id);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'rename' && (
        <RenameSubjectDialog
          tenantId={tenantId}
          establishmentId={path.establishmentId}
          subject={open.subject}
          rename={actions.rename}
          onDone={(subject) => {
            const names = { nameFr: subject.nameFr, nameAr: subject.nameAr };
            setSubjects((all) => all.map((s) => (s.id === subject.id ? subject : s)));
            const named = <T extends { subjectId: string }>(all: readonly T[]) =>
              all.map((r) => (r.subjectId === subject.id ? { ...r, names } : r));
            setRows(named);
            // Saved already: "Annuler" keeps it.
            setBase((level) => ({ ...level, subjects: named(level.subjects) }));
            setRenamed({});
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'withdraw' && (
        <WithdrawDialog
          tenantId={tenantId}
          path={path}
          row={open.row}
          levelLabel={levelLabel}
          teachersOf={actions.teachersOf}
          onConfirm={() => {
            edit(open.row.subjectId, { gone: true });
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'conflict' && (
        <ConflictDialog
          differences={differences(open.fresh, rows)}
          onKeepSaved={() => {
            show(open.fresh);
            setOpen(null);
          }}
          onKeepMine={() => {
            const merged = onTopOf(open.fresh, rows);
            setBase(open.fresh);
            setRows(merged);
            if (cameBack(rows, merged)) setFailure({ ok: false, code: 'subject.inUse' });
            setOpen(null);
          }}
        />
      )}
      <LeavePageDialog open={leaving.asking} onStay={leaving.stay} onLeave={leaving.leave} />
    </>
  );
}

/** On a phone the line is a small card: name and order, then the coefficient and "Retirer". */
function SubjectRow({
  row,
  first,
  last,
  changed,
  canChange,
  disabled,
  onEdit,
  onMove,
  onTakeOut,
  onRename,
}: {
  row: Row;
  first: boolean;
  last: boolean;
  changed: boolean;
  canChange: boolean;
  disabled: boolean;
  onEdit: (change: Partial<Row>) => void;
  onMove: (step: -1 | 1) => void;
  onTakeOut: () => void;
  onRename: () => void;
}) {
  const t = useTranslations('subjects');
  const locale = useLocale();
  const name = subjectName(row.names, locale);
  const wrong = isWrong(row);
  const errorId = `${fieldId(row.subjectId)}-error`;
  return (
    <TableRow
      data-testid="level-subject"
      className="max-md:grid max-md:grid-cols-[1fr_auto_auto] max-md:items-center max-md:gap-x-2 max-md:py-2"
    >
      <TableCell className="max-md:p-0">
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <SubjectName names={row.names} className={cn(row.gone && 'line-through')} />
          {canChange && !row.gone && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground max-md:size-11"
              aria-label={t('rename.one', { name })}
              disabled={disabled}
              onClick={onRename}
              data-testid="subject-rename"
            >
              <PencilIcon aria-hidden />
            </Button>
          )}
          {changed && (
            <Badge variant="warning" data-testid="row-unsaved">
              {t('unsaved')}
            </Badge>
          )}
        </span>
      </TableCell>
      <TableCell className="max-md:row-start-2 max-md:p-0">
        {row.gone ? null : canChange ? (
          <span className="flex min-h-11 items-center gap-2 md:min-h-0">
            <Checkbox
              id={`counted-${row.subjectId}`}
              checked={row.counted}
              disabled={disabled}
              aria-label={`${t('table.counted')} — ${name}`}
              onCheckedChange={(counted) => onEdit({ counted })}
              data-testid="subject-counted"
            />
            <span aria-hidden className="md:hidden">
              {t('table.countedShort')}
            </span>
          </span>
        ) : (
          t(row.counted ? 'table.yes' : 'table.no')
        )}
      </TableCell>
      <TableCell className="max-md:row-start-2 max-md:p-0">
        {row.gone ? (
          <span className="text-muted-foreground">{t('table.goes')}</span>
        ) : !row.counted ? (
          <span className="text-muted-foreground">{t('table.notCounted')}</span>
        ) : canChange ? (
          <>
            <span className="flex items-center gap-2.5">
              <Input
                id={fieldId(row.subjectId)}
                value={row.coefficient}
                onChange={(e) => onEdit({ coefficient: e.target.value })}
                aria-label={`${t('table.coefficient')} — ${name}`}
                aria-invalid={wrong ? true : undefined}
                aria-describedby={wrong ? errorId : undefined}
                inputMode="decimal"
                autoComplete="off"
                maxLength={5}
                dir="ltr"
                disabled={disabled}
                className="w-18 scroll-mb-24"
                data-testid="subject-coefficient"
              />
              {isMissing(row) && (
                <span className="font-medium text-warning max-md:sr-only">
                  {t('table.missing')}
                </span>
              )}
            </span>
            {wrong && (
              <span id={errorId} className="mt-1 block font-medium text-destructive max-md:sr-only">
                {t('table.wrong')}
              </span>
            )}
          </>
        ) : row.coefficient ? (
          <bdi dir="ltr" className="tabular-nums">
            {row.coefficient}
          </bdi>
        ) : (
          t('table.missing')
        )}
      </TableCell>
      {canChange && (
        <>
          <TableCell className="max-md:col-span-2 max-md:col-start-2 max-md:row-start-1 max-md:justify-self-end max-md:p-0">
            <span className="flex">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                id={`up-${row.subjectId}`}
                className="max-md:size-11"
                aria-label={t('table.up', { name })}
                disabled={disabled || first}
                onClick={() => onMove(-1)}
                data-testid="subject-up"
              >
                <ChevronUpIcon aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                id={`down-${row.subjectId}`}
                className="max-md:size-11"
                aria-label={t('table.down', { name })}
                disabled={disabled || last}
                onClick={() => onMove(1)}
                data-testid="subject-down"
              >
                <ChevronDownIcon aria-hidden />
              </Button>
            </span>
          </TableCell>
          <TableCell className="max-md:row-start-2 max-md:p-0">
            <Button
              type="button"
              variant="outline"
              className="max-md:min-h-11"
              disabled={disabled}
              aria-label={t(row.gone ? 'table.putBackOne' : 'table.removeOne', { name })}
              onClick={() => (row.gone ? onEdit({ gone: false }) : onTakeOut())}
              data-testid={row.gone ? 'subject-put-back' : 'subject-remove'}
            >
              {t(row.gone ? 'table.putBack' : 'table.remove')}
            </Button>
          </TableCell>
        </>
      )}
      {wrong && (
        <TableCell className="p-0 pt-1 font-medium text-destructive max-md:col-span-3 md:hidden">
          <span aria-hidden>{t('table.wrong')}</span>
        </TableCell>
      )}
    </TableRow>
  );
}
