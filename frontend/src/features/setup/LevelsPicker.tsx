'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useMemo, useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import type { deactivateOfferedLevels, saveOfferedLevels, updateOfferedLevel } from './actions';
import { ActiveBadge } from './ActiveBadge';
import { label, pairKey } from './catalog-label';
import { FieldErrorText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import { InUseDialog } from '@/components/InUseDialog';
import { initialLevelsState, isUnchanged, type LevelsState, selectionOf } from './levels';
import { selectionErrors } from './schemas';
import type { Catalog, CatalogCycle, CatalogLevel, Cycle, OfferedLevel } from './types';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import { useSetupAction } from './use-setup-action';
import { WizardNav } from './WizardNav';

/**
 * Step 4 / Settings "Niveaux et sections" (AC-5, AC-6, AC-8, design §6.3/§8.4): the catalog by
 * cycle, the establishment's cycles open and the others collapsed; sections under the ticked
 * `REQUIRED` levels. Saving sets the selection; removing a level that has classes opens the
 * in-use dialog, which deactivates it instead and saves again.
 */
export function LevelsPicker({
  tenantId,
  mode,
  establishmentId,
  academicYearId,
  catalog,
  cycles,
  offered,
  previousHref,
  actions,
}: {
  tenantId: string;
  mode: 'wizard' | 'settings';
  establishmentId: string;
  academicYearId: string;
  catalog: Catalog;
  cycles: Cycle[];
  offered: OfferedLevel[];
  previousHref?: string | null;
  actions: {
    save: typeof saveOfferedLevels;
    deactivate: typeof deactivateOfferedLevels;
    /** Reactivation (PATCH `active: true`): saving the selection never reactivates. */
    update: typeof updateOfferedLevel;
  };
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const initial = useMemo(
    () => initialLevelsState(catalog, cycles, offered),
    [catalog, cycles, offered],
  );
  const [state, setState, clearDraft] = useFormDraft<LevelsState>(
    draftKey(tenantId, 'levels', academicYearId),
    initial,
  );
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState<string[]>([]);
  const { pending, failure, saved, run, setFailure } = useSetupAction();
  const deactivation = useSetupAction();
  const reactivation = useSetupAction();

  /** A ticked pair that exists deactivated: badge + "Réactiver" (AC-8). */
  function inactiveMark(pair: OfferedLevel | undefined, ticked: boolean) {
    if (!pair || pair.active) return null;
    return (
      <>
        <ActiveBadge active={false} />
        {ticked && (
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={reactivation.pending}
            data-testid={`reactivate-${pair.shortCode}`}
            onClick={() =>
              reactivation.run(() =>
                actions.update({
                  tenantId,
                  establishmentId,
                  academicYearId,
                  offeredLevelId: pair.id,
                  patch: { version: pair.version, active: true },
                }),
              )
            }
          >
            {t('common.activate')}
          </Button>
        )}
      </>
    );
  }
  const byKey = useMemo(
    () => new Map(offered.map((o) => [pairKey(o.catalogLevelId, o.catalogSectionId), o])),
    [offered],
  );

  // Errors are `levels[i]` of the submitted selection: map them back to level ids.
  const levelErrors = new Map<string, string>();
  for (const [field, code] of Object.entries({ ...failure?.fieldErrors, ...clientErrors })) {
    const m = /^levels\[(\d+)\]/.exec(field);
    const levelId = m ? submitted[Number(m[1])] : undefined;
    if (levelId && !levelErrors.has(levelId)) levelErrors.set(levelId, code);
  }
  const inUseNames = (failure?.inUse ?? [])
    .map((id) => offered.find((o) => o.id === id))
    .filter((o): o is OfferedLevel => !!o)
    .map((o) => label(o, locale));

  function toggleLevel(levelId: string, checked: boolean) {
    setState((s) => ({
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

  function save(next: LevelsState) {
    const selection = selectionOf(catalog, next);
    setSubmitted(selection.levels.map((l) => l.catalogLevelId));
    const errors = selectionErrors(selection, catalog);
    setClientErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFailure({ ok: false, fieldErrors: errors });
      return;
    }
    run(
      () =>
        actions.save({
          tenantId,
          mode,
          establishmentId,
          academicYearId,
          selection,
          unchanged: isUnchanged(selection, offered),
        }),
      { onSuccess: clearDraft },
    );
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    save(state);
  }

  /**
   * AC-8: deactivate the in-use levels (PATCH), keep them in the selection, then save again: the
   * PUT keeps their `active: false`.
   */
  function deactivateInUse() {
    const levels = (failure?.inUse ?? [])
      .map((id) => offered.find((o) => o.id === id))
      .filter((o): o is OfferedLevel => !!o);
    const keys = levels.map((o) => pairKey(o.catalogLevelId, o.catalogSectionId));
    const next: LevelsState = {
      levels: [...new Set([...state.levels, ...levels.map((o) => o.catalogLevelId)])],
      sections: [...new Set([...state.sections, ...keys.filter((k) => k.includes('/'))])],
    };
    deactivation.run(
      () =>
        actions.deactivate({
          tenantId,
          establishmentId,
          academicYearId,
          levels: levels.map((o) => ({ id: o.id, version: o.version })),
        }),
      {
        onSuccess: () => {
          setState(next);
          save(next);
        },
      },
    );
  }

  function renderLevel(level: CatalogLevel) {
    const ticked = state.levels.includes(level.id);
    const existing = byKey.get(pairKey(level.id));
    const error = levelErrors.get(level.id);
    return (
      <li key={level.id} className="flex flex-col gap-2" data-testid={`level-${level.code}`}>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={ticked}
            onChange={(e) => toggleLevel(level.id, e.target.checked)}
            aria-invalid={error ? true : undefined}
            data-testid={`level-check-${level.code}`}
          />
          <span>{label(level, locale)}</span>
          <span className="text-xs text-gray-500 tabular-nums">({level.shortCode})</span>
          {inactiveMark(existing, ticked)}
        </label>
        {ticked && level.sectionMode === 'REQUIRED' && (
          <fieldset className="ms-6 flex flex-col gap-1.5">
            <legend className="mb-1 text-xs font-medium text-gray-500">
              {t('levels.sections')}
            </legend>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {level.sections.map((section) => {
                const key = pairKey(level.id, section.id);
                const pair = byKey.get(key);
                return (
                  <label key={section.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={state.sections.includes(key)}
                      onChange={(e) => toggleSection(key, e.target.checked)}
                      data-testid={`section-check-${level.code}-${section.code}`}
                    />
                    <span>{label(section, locale)}</span>
                    {inactiveMark(pair, state.sections.includes(key))}
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
        <FieldErrorText code={error} testId={`level-error-${level.code}`} />
      </li>
    );
  }

  function renderCycle(cycle: CatalogCycle) {
    return (
      <ul className="flex flex-col gap-3" data-testid={`cycle-levels-${cycle.code}`}>
        {cycle.levels.map(renderLevel)}
      </ul>
    );
  }

  const own = catalog.cycles.filter((c) => cycles.includes(c.code));
  const others = catalog.cycles.filter((c) => !cycles.includes(c.code));

  return (
    <form onSubmit={submit} noValidate data-testid="levels-form" className="flex flex-col gap-6">
      <FormFeedback
        failure={
          failure?.inUse ? { ...failure, code: undefined } : (failure ?? reactivation.failure)
        }
        saved={saved}
        testId="levels"
      />
      <p className="text-sm text-gray-500 dark:text-gray-400">{t('levels.hint')}</p>
      {own.map((cycle) => (
        <section
          key={cycle.code}
          className="flex flex-col gap-3 rounded-2xl border border-gray-200 p-4 dark:border-gray-800"
        >
          <h2 className="font-semibold text-gray-800 dark:text-white/90">{label(cycle, locale)}</h2>
          {renderCycle(cycle)}
        </section>
      ))}
      {others.map((cycle) => (
        <details
          key={cycle.code}
          className="rounded-2xl border border-gray-200 p-4 dark:border-gray-800"
          data-testid={`other-cycle-${cycle.code}`}
        >
          <summary className="cursor-pointer font-semibold text-gray-700 dark:text-gray-300">
            {label(cycle, locale)}
          </summary>
          <div className="mt-3">{renderCycle(cycle)}</div>
        </details>
      ))}

      <InUseDialog
        open={inUseNames.length > 0}
        names={inUseNames}
        pending={deactivation.pending || pending}
        onDeactivate={deactivateInUse}
        onCancel={() => setFailure(null)}
      />

      <WizardNav mode={mode} previousHref={previousHref} pending={pending} />
    </form>
  );
}
