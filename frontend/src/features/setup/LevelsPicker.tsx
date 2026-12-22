'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, Fragment, useMemo, useState } from 'react';
import { FieldErrorText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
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
import { InUseDialog } from '@/components/InUseDialog';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import type { saveOfferedLevels } from './actions';
import { ActiveBadge } from './ActiveBadge';
import { label, pairKey } from './catalog-label';
import {
  defaultShortCode,
  initialLevelsState,
  type LevelsState,
  planLevels,
  selectionOf,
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
  const [confirming, setConfirming] = useState(false);
  const { pending, failure, saved, run, setFailure } = useSetupAction();
  const byKey = useMemo(
    () => new Map(offered.map((o) => [pairKey(o.catalogLevelId, o.catalogSectionId), o])),
    [offered],
  );
  const plan = planLevels(catalog, state, offered, classCounts);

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
    const ticked = selectionOf(catalog, state);
    setSubmitted(ticked.levels.map((l) => l.catalogLevelId));
    const errors = selectionErrors(ticked, catalog);
    setClientErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFailure({ ok: false, fieldErrors: errors });
      return;
    }
    if (plan.deactivate.length > 0) setConfirming(true);
    else save();
  }

  function save() {
    setConfirming(false);
    setSubmitted(plan.selection.levels.map((l) => l.catalogLevelId));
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
      { onSuccess: clearDraft },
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
              data-testid={`code-${level.code}${section ? `-${section.code}` : ''}`}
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
        <TableRow data-testid={`level-${level.code}`}>
          <TableCell className="w-12">
            <Checkbox
              id={checkId}
              checked={ticked}
              onChange={(e) => toggleLevel(level.id, e.target.checked)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${checkId}-error` : undefined}
              data-testid={`level-check-${level.code}`}
            />
          </TableCell>
          <TableCell>
            <label htmlFor={checkId} className="font-medium text-gray-800 dark:text-white/90">
              {label(level, locale)}
            </label>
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
        </TableRow>
        {ticked &&
          withSections &&
          level.sections.map((section) => {
            const key = pairKey(level.id, section.id);
            const on = state.sections.includes(key);
            return (
              <TableRow key={key} className="bg-gray-50/60 dark:bg-white/2">
                <TableCell />
                <TableCell>
                  <label className="flex items-center gap-2.5">
                    <Checkbox
                      checked={on}
                      onChange={(e) => toggleSection(key, e.target.checked)}
                      data-testid={`section-check-${level.code}-${section.code}`}
                    />
                    {label(section, locale)}
                  </label>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <bdi lang={otherLocale}>{label(section, otherLocale)}</bdi>
                </TableCell>
                {codeCell(level, section, on)}
                {classCell(byKey.get(key))}
              </TableRow>
            );
          })}
      </Fragment>
    );
  }

  function renderCycle(cycle: CatalogCycle) {
    return (
      <Table data-testid={`cycle-levels-${cycle.code}`}>
        <TableHeader className="bg-gray-50 dark:bg-white/3">
          <TableRow>
            <TableHead>{t('levels.open')}</TableHead>
            <TableHead>{t('levels.level')}</TableHead>
            <TableHead className="hidden md:table-cell">{t('levels.otherLanguage')}</TableHead>
            <TableHead>{t('levels.shortCode')}</TableHead>
            {mode === 'settings' && <TableHead>{t('steps.CLASSES')}</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>{cycle.levels.map(renderLevel)}</TableBody>
      </Table>
    );
  }

  const own = catalog.cycles.filter((c) => cycles.includes(c.code));
  const others = catalog.cycles.filter((c) => !cycles.includes(c.code));
  const lostClasses = plan.deactivate.reduce((n, o) => n + (classCounts[o.id] ?? 0), 0);

  return (
    <form onSubmit={submit} noValidate data-testid="levels-form" className="flex flex-col gap-6">
      <FormFeedback failure={failure} saved={saved} testId="levels" />
      {own.map((cycle) => (
        <section key={cycle.code} className="flex flex-col gap-2.5">
          {own.length > 1 && (
            <h2 className="font-semibold text-gray-800 dark:text-white/90">
              {label(cycle, locale)}
            </h2>
          )}
          {renderCycle(cycle)}
        </section>
      ))}
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('levels.codeHint')}</p>
      {mode === 'settings' && (
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('levels.deactivateHint')}</p>
      )}
      {others.map((cycle) => (
        <details
          key={cycle.code}
          className="rounded-xl border border-gray-200 p-4 dark:border-gray-800"
          data-testid={`other-cycle-${cycle.code}`}
        >
          <summary className="cursor-pointer text-sm font-medium text-gray-700 dark:text-gray-300">
            {t('levels.otherCycle', { cycle: label(cycle, locale) })}
          </summary>
          <div className="mt-3">{renderCycle(cycle)}</div>
        </details>
      ))}

      <InUseDialog
        open={confirming}
        title={t('levels.deactivateTitle')}
        description={t('levels.deactivateDescription', { count: lostClasses })}
        names={plan.deactivate.map((o) => label(o, locale))}
        pending={pending}
        onDeactivate={save}
        onCancel={() => setConfirming(false)}
      />

      <WizardNav mode={mode} previousHref={previousHref} pending={pending} />
    </form>
  );
}
