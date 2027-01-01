'use client';

import { Fold } from '@/components/Fold';
import { TriangleAlertIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, Fragment, useMemo, useState } from 'react';
import { FieldErrorText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import { InUseDialog } from '@/components/InUseDialog';
import { LeavePageDialog } from '@/components/LeavePageDialog';
import { useLeavePage } from '@/components/use-leave-page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { TableFrame } from '@/components/TableFrame';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import type { saveOfferedLevels } from './actions';
import { ActiveBadge } from './ActiveBadge';
import { label, pairKey } from './catalog-label';
import {
  changedKeys,
  defaultShortCode,
  initialLevelsState,
  type LevelsPlan,
  type LevelsState,
  planLevels,
  selectedPairKeys,
  selectionOf,
  withLevel,
} from './levels';
import { selectionErrors } from './schemas';
import type {
  Catalog,
  CatalogCycle,
  CatalogLevel,
  CatalogSection,
  Cycle,
  OfferedLevel,
} from './types';
import { useSetupAction } from './use-setup-action';
import { WizardNav } from './WizardNav';

/** What is saved: one level with its sections, or everything. */
type Scope = 'all' | (string & {});

const codeOf = (level: CatalogLevel, section: CatalogSection | null) =>
  `${level.code}${section ? `-${section.code}` : ''}`;

/**
 * Step 4 / Settings "Niveaux" (AC-5, AC-6, AC-8a): one row per level of the catalog with its name in
 * both languages and its short code, the establishment's cycles open and the others folded; the
 * sections under a ticked secondary level. Ticked = open this year. Unticking a level that has
 * classes deactivates both, after a confirmation.
 */
export function LevelsPicker({
  tenantId,
  mode,
  establishmentId,
  academicYearId,
  catalog,
  cycles,
  offered,
  classCounts,
  subjectCounts = {},
  previousHref,
  action,
}: {
  tenantId: string;
  mode: 'wizard' | 'settings';
  establishmentId: string;
  academicYearId: string;
  catalog: Catalog;
  cycles: Cycle[];
  offered: OfferedLevel[];
  /** Classes (active or not) by offered level id. */
  classCounts: Record<string, number>;
  /** Subjects by offered level id (F-201): they go with a level that is removed. */
  subjectCounts?: Record<string, number>;
  previousHref?: string | null;
  action: typeof saveOfferedLevels;
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const otherLocale = locale === 'ar' ? 'fr' : 'ar';
  const initial = useMemo(
    () => initialLevelsState(catalog, cycles, offered),
    [catalog, cycles, offered],
  );
  const [state, setState, clearDraft] = useFormDraft<LevelsState>(
    draftKey(tenantId, 'level-table', academicYearId),
    initial,
  );
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState<string[]>([]);
  /** Asked before deactivating classes: for one level, or for the whole table. */
  const [confirming, setConfirming] = useState<Scope | null>(null);
  const { pending, failure, saved, run, setFailure } = useSetupAction();
  const byKey = useMemo(
    () => new Map(offered.map((o) => [pairKey(o.catalogLevelId, o.catalogSectionId), o])),
    [offered],
  );
  // Nothing saved yet: the levels ticked by default are saved together, not row by row.
  const byRow = mode === 'settings' && offered.length > 0;
  const changed = useMemo(
    () => (byRow ? changedKeys(catalog, state, initial, offered) : new Set<string>()),
    [byRow, catalog, state, initial, offered],
  );
  const changedLevels = new Set([...changed].map((key) => key.split('/')[0]));
  const leaving = useLeavePage(changedLevels.size > 0);
  /** One level is saved without what is not saved in the other rows (IMP-003). */
  const planOf = (scope: Scope) => {
    const next = scope === 'all' ? state : withLevel(initial, state, scope);
    return { next, plan: planLevels(catalog, next, offered, classCounts) };
  };

  // Errors are `levels[i]` of the submitted selection: map them back to level ids.
  const levelErrors = new Map<string, string>();
  for (const [field, code] of Object.entries({ ...failure?.fieldErrors, ...clientErrors })) {
    const m = /^levels\[(\d+)\]/.exec(field);
    const levelId = m ? submitted[Number(m[1])] : undefined;
    if (levelId && !levelErrors.has(levelId)) levelErrors.set(levelId, code);
  }

  function toggleLevel(levelId: string, checked: boolean) {
    setState((s) => ({
      ...s,
      levels: checked ? [...s.levels, levelId] : s.levels.filter((id) => id !== levelId),
      sections: checked ? s.sections : s.sections.filter((k) => !k.startsWith(`${levelId}/`)),
    }));
  }

  function toggleSection(key: string, checked: boolean) {
    setState((s) => ({
      ...s,
      sections: checked ? [...s.sections, key] : s.sections.filter((k) => k !== key),
    }));
  }

  function setCode(key: string, value: string) {
    setState((s) => ({ ...s, codes: { ...s.codes, [key]: value } }));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    ask('all');
  }

  function ask(scope: Scope) {
    const { next, plan } = planOf(scope);
    const ticked = selectionOf(catalog, next);
    setSubmitted(ticked.levels.map((l) => l.catalogLevelId));
    const errors = selectionErrors(ticked, catalog);
    setClientErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFailure({ ok: false, fieldErrors: errors });
      return;
    }
    if (plan.deactivate.length > 0 || lostSubjects(plan) > 0) setConfirming(scope);
    else save(scope);
  }

  /** Subjects of the levels without classes that the save removes. */
  function lostSubjects(plan: LevelsPlan) {
    const kept = new Set(selectedPairKeys(plan.selection));
    return offered
      .filter((o) => !kept.has(pairKey(o.catalogLevelId, o.catalogSectionId)))
      .reduce((n, o) => n + (subjectCounts[o.id] ?? 0), 0);
  }

  function save(scope: Scope) {
    const { plan } = planOf(scope);
    setConfirming(null);
    setSubmitted(plan.selection.levels.map((l) => l.catalogLevelId));
    const last = scope === 'all' || [...changedLevels].every((id) => id === scope);
    run(
      () =>
        action({
          tenantId,
          mode,
          establishmentId,
          academicYearId,
          selection: plan.selection,
          selectionChanged: plan.selectionChanged,
          deactivate: plan.deactivate.map((o) => ({ id: o.id, version: o.version })),
          activate: plan.activate.map((o) => o.id),
          codes: plan.codes,
        }),
      { onSuccess: () => last && clearDraft() },
    );
  }

  const undo = (levelId: string) => setState((x) => withLevel(x, initial, levelId));

  /** "Enregistrer" and "Annuler" of a changed row. A level and its sections are saved together. */
  function rowButtons(level: CatalogLevel, name: string, testId: string) {
    return (
      <div className="flex gap-2 max-sm:*:flex-1">
        <Button
          type="button"
          size="sm"
          disabled={pending}
          aria-label={t('levels.saveRow', { name })}
          onClick={() => ask(level.id)}
          data-testid={`${testId}-save`}
        >
          {t('common.save')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          aria-label={t('levels.undoRow', { name })}
          onClick={() => undo(level.id)}
          data-testid={`${testId}-undo`}
        >
          {t('common.cancel')}
        </Button>
      </div>
    );
  }

  const unsaved = (key: string) =>
    changed.has(key) && (
      <Badge variant="warning" className="max-sm:hidden" data-testid="row-unsaved">
        <TriangleAlertIcon />
        {t('levels.unsaved')}
      </Badge>
    );

  /** Column "Action"; on a phone the buttons are on a line of their own under the row. */
  function actionCell(level: CatalogLevel, section: CatalogSection | null) {
    if (mode !== 'settings') return null;
    const key = pairKey(level.id, section?.id);
    return (
      <TableCell className="hidden sm:table-cell">
        {changed.has(key)
          ? rowButtons(level, label(section ?? level, locale), `row-${codeOf(level, section)}`)
          : null}
      </TableCell>
    );
  }
  function phoneActions(level: CatalogLevel, section: CatalogSection | null) {
    if (!changed.has(pairKey(level.id, section?.id))) return null;
    return (
      <TableRow className="bg-warning-ground sm:hidden">
        <TableCell colSpan={4}>
          <p className="mb-2 flex items-center gap-1.5 font-medium text-warning">
            <TriangleAlertIcon aria-hidden className="size-4 shrink-0" />
            {t('levels.unsaved')}
          </p>
          {rowButtons(level, label(section ?? level, locale), `phone-${codeOf(level, section)}`)}
        </TableCell>
      </TableRow>
    );
  }

  function codeCell(level: CatalogLevel, section: CatalogSection | null, ticked: boolean) {
    const key = pairKey(level.id, section?.id);
    const existing = byKey.get(key);
    const error = failure?.fieldErrors?.[`codes.${key}`];
    return (
      <TableCell className="w-28">
        {ticked && (
          <>
            <Input
              aria-label={`${t('levels.shortCode')} — ${label(section ?? level, locale)}`}
              value={state.codes?.[key] ?? defaultShortCode(level, section, existing)}
              onChange={(e) => setCode(key, e.target.value)}
              aria-invalid={error ? true : undefined}
              maxLength={10}
              dir="ltr"
              data-testid={`code-${codeOf(level, section)}`}
            />
            <FieldErrorText code={error} />
          </>
        )}
      </TableCell>
    );
  }

  function classCell(existing: OfferedLevel | undefined) {
    if (mode !== 'settings') return null;
    return (
      <TableCell className="tabular-nums">
        <span className="flex flex-wrap items-center gap-2">
          {existing ? (classCounts[existing.id] ?? 0) : 0}
          {existing && !existing.active && <ActiveBadge active={false} />}
        </span>
      </TableCell>
    );
  }

  function renderLevel(level: CatalogLevel) {
    const ticked = state.levels.includes(level.id);
    const withSections = level.sectionMode === 'REQUIRED';
    const error = levelErrors.get(level.id);
    const checkId = `level-${level.id}`;
    return (
      <Fragment key={level.id}>
        <TableRow
          data-testid={`level-${level.code}`}
          className={cn(changed.has(level.id) && 'bg-warning-ground hover:bg-warning-ground')}
        >
          <TableCell className="w-12">
            <Checkbox
              id={checkId}
              checked={ticked}
              onCheckedChange={(checked) => toggleLevel(level.id, checked)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${checkId}-error` : undefined}
              data-testid={`level-check-${level.code}`}
            />
          </TableCell>
          <TableCell>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Label htmlFor={checkId} className="leading-snug">
                {label(level, locale)}
              </Label>
              {unsaved(level.id)}
            </span>
            <FieldErrorText
              id={`${checkId}-error`}
              code={error}
              testId={`level-error-${level.code}`}
            />
          </TableCell>
          <TableCell className="hidden md:table-cell">
            <bdi lang={otherLocale}>{label(level, otherLocale)}</bdi>
          </TableCell>
          {withSections ? <TableCell /> : codeCell(level, null, ticked)}
          {withSections
            ? mode === 'settings' && <TableCell />
            : classCell(byKey.get(pairKey(level.id)))}
          {actionCell(level, null)}
        </TableRow>
        {phoneActions(level, null)}
        {ticked &&
          withSections &&
          level.sections.map((section) => {
            const key = pairKey(level.id, section.id);
            const on = state.sections.includes(key);
            return (
              <Fragment key={key}>
                <TableRow className={changed.has(key) ? 'bg-warning-ground' : 'bg-muted/50'}>
                  <TableCell />
                  <TableCell>
                    <Label className="font-normal">
                      <Checkbox
                        checked={on}
                        onCheckedChange={(checked) => toggleSection(key, checked)}
                        data-testid={`section-check-${level.code}-${section.code}`}
                      />
                      {label(section, locale)}
                    </Label>
                    {unsaved(key)}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <bdi lang={otherLocale}>{label(section, otherLocale)}</bdi>
                  </TableCell>
                  {codeCell(level, section, on)}
                  {classCell(byKey.get(key))}
                  {actionCell(level, section)}
                </TableRow>
                {phoneActions(level, section)}
              </Fragment>
            );
          })}
      </Fragment>
    );
  }

  function renderCycle(cycle: CatalogCycle) {
    return (
      <TableFrame>
        <Table data-testid={`cycle-levels-${cycle.code}`}>
          <TableHeader>
            <TableRow>
              <TableHead>{t('levels.open')}</TableHead>
              <TableHead>{t('levels.level')}</TableHead>
              <TableHead className="hidden md:table-cell">{t('levels.otherLanguage')}</TableHead>
              <TableHead>{t('levels.shortCode')}</TableHead>
              {mode === 'settings' && (
                <>
                  <TableHead>{t('steps.CLASSES')}</TableHead>
                  <TableHead className="hidden w-52 sm:table-cell">{t('common.action')}</TableHead>
                </>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>{cycle.levels.map(renderLevel)}</TableBody>
        </Table>
      </TableFrame>
    );
  }

  const own = catalog.cycles.filter((c) => cycles.includes(c.code));
  const others = catalog.cycles.filter((c) => !cycles.includes(c.code));
  const deactivated = confirming ? planOf(confirming).plan.deactivate : [];
  const lostClasses = deactivated.reduce((n, o) => n + (classCounts[o.id] ?? 0), 0);
  const lost = confirming ? lostSubjects(planOf(confirming).plan) : 0;

  return (
    <form onSubmit={submit} noValidate data-testid="levels-form" className="flex flex-col gap-6">
      <FormFeedback failure={failure} saved={saved} testId="levels" />
      {own.map((cycle) => (
        <section key={cycle.code} className="flex flex-col gap-3">
          {own.length > 1 && (
            <h2 className="font-heading text-xl font-semibold">{label(cycle, locale)}</h2>
          )}
          {renderCycle(cycle)}
        </section>
      ))}
      <p className="text-sm text-muted-foreground">{t('levels.codeHint')}</p>
      {mode === 'settings' && (
        <p className="text-sm text-muted-foreground">{t('levels.deactivateHint')}</p>
      )}
      {others.map((cycle) => (
        <Fold
          key={cycle.code}
          title={t('levels.otherCycle', { cycle: label(cycle, locale) })}
          testId={`other-cycle-${cycle.code}`}
        >
          {renderCycle(cycle)}
        </Fold>
      ))}

      <InUseDialog
        open={confirming !== null}
        title={t(deactivated.length > 0 ? 'levels.deactivateTitle' : 'levels.removeTitle')}
        description={[
          deactivated.length > 0 && t('levels.deactivateDescription', { count: lostClasses }),
          lost > 0 && t('levels.subjectsLost', { count: lost }),
        ]
          .filter(Boolean)
          .join(' ')}
        actionLabel={deactivated.length > 0 ? undefined : t('levels.removeConfirm')}
        names={deactivated.map((o) => label(o, locale))}
        pending={pending}
        onDeactivate={() => confirming && save(confirming)}
        onCancel={() => setConfirming(null)}
      />

      {changedLevels.size > 0 ? (
        <div
          className="sticky bottom-0 z-10 -mx-(--page-x) flex flex-wrap items-center justify-between gap-3 border-t bg-background px-(--page-x) py-3"
          data-testid="unsaved-bar"
        >
          <span role="status" className="flex items-center gap-2 text-sm font-medium text-warning">
            <TriangleAlertIcon aria-hidden className="size-4 shrink-0" />
            {t('levels.unsavedCount', { count: changedLevels.size })}
          </span>
          <Button
            type="submit"
            className="max-sm:w-full"
            disabled={pending}
            data-testid="settings-save"
          >
            {pending ? t('common.saving') : t('levels.saveAll')}
          </Button>
        </div>
      ) : (
        <WizardNav mode={mode} previousHref={previousHref} pending={pending} />
      )}
      <LeavePageDialog
        open={leaving.asking}
        onStay={leaving.stay}
        onLeave={() => {
          clearDraft();
          leaving.leave();
        }}
      />
    </form>
  );
}
