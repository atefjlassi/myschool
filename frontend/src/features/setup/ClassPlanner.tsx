'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useMemo, useState } from 'react';
import { FieldErrorText, FieldText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import type { createClasses } from './actions';
import { label } from './catalog-label';
import {
  CLASS_PATTERNS,
  DEFAULT_CLASS_PATTERN,
  duplicateIndexes,
  generateClassNames,
  MAX_CLASSES_PER_LEVEL,
} from './class-names';
import type { ClassRowValues } from './schemas';
import type { OfferedLevel, SchoolClass } from './types';
import { useSetupAction } from './use-setup-action';
import { WizardNav } from './WizardNav';

type LevelPlan = {
  count: string;
  capacity: string;
  /** Names typed over the proposed ones, by position. */
  names?: Record<number, string>;
};
type PlannerState = {
  pattern: string;
  /** The pattern is typed instead of chosen. */
  custom?: boolean;
  levels: Record<string, LevelPlan>;
};

/**
 * Step 5 (AC-7, AC-7a): how many classes and places per open level; the names are proposed and can
 * be changed before anything is created. All the levels are created in one request, all or nothing.
 * Numbering continues after the classes that exist.
 */
export function ClassPlanner({
  tenantId,
  establishmentId,
  academicYearId,
  levels,
  existing,
  previousHref,
  action,
}: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  levels: OfferedLevel[];
  existing: SchoolClass[];
  previousHref?: string | null;
  action: typeof createClasses;
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const active = useMemo(() => levels.filter((l) => l.active), [levels]);
  const saved = useMemo(() => {
    const out: Record<string, SchoolClass[]> = {};
    for (const c of existing) (out[c.offeredLevelId] ??= []).push(c);
    return out;
  }, [existing]);
  const initial = useMemo<PlannerState>(
    () => ({
      pattern: DEFAULT_CLASS_PATTERN,
      levels: Object.fromEntries(
        active.map((l) => [l.id, { count: saved[l.id] ? '0' : '1', capacity: '' }]),
      ),
    }),
    [active, saved],
  );
  const [state, setState, clearDraft] = useFormDraft(
    draftKey(tenantId, 'class-plan', academicYearId),
    initial,
  );
  const [naming, setNaming] = useState(false);
  const { pending, failure, saved: savedFlag, run } = useSetupAction();

  const planOf = (id: string): LevelPlan => state.levels[id] ?? { count: '0', capacity: '' };
  const setPlan = (id: string, change: Partial<LevelPlan>) =>
    setState((s) => ({ ...s, levels: { ...s.levels, [id]: { ...planOf(id), ...change } } }));

  // Rows of every level, in the order they are sent: `classes[i]` errors point back at them.
  const rows: ClassRowValues[] = [];
  const planned = active.map((level) => {
    const plan = planOf(level.id);
    const result = generateClassNames(
      state.pattern,
      level.shortCode,
      Number(plan.count || '0'),
      (saved[level.id]?.length ?? 0) + 1,
    );
    const first = rows.length;
    const names = result.ok ? result.names.map((name, i) => plan.names?.[i] ?? name) : [];
    for (const name of names) {
      rows.push({ offeredLevelId: level.id, name, capacity: plan.capacity });
    }
    return { level, plan, names, first, error: result.ok ? undefined : `class.${result.error}` };
  });
  const duplicates = duplicateIndexes(
    rows.map((r) => r.name),
    existing.map((c) => c.name),
  );
  const invalid = planned.some((p) => p.error);
  const places = rows.reduce((n, r) => n + (Number(r.capacity) || 0), 0);
  const custom = state.custom ?? false;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (invalid) return;
    run(() => action({ tenantId, mode: 'wizard', establishmentId, academicYearId, rows }), {
      onSuccess: clearDraft,
    });
  }

  return (
    <form onSubmit={submit} noValidate data-testid="class-planner" className="flex flex-col gap-5">
      <FormFeedback failure={failure} saved={savedFlag} testId="classes" />
      <div
        aria-hidden
        className="hidden grid-cols-[1.2fr_7rem_8rem_2fr] gap-4 border-b border-gray-200 pb-2 text-xs font-medium text-gray-600 md:grid dark:border-gray-800 dark:text-gray-400"
      >
        <span>{t('classes.level')}</span>
        <span>{t('classes.count')}</span>
        <span>{t('classes.places')}</span>
        <span>{t('classes.created')}</span>
      </div>
      <ul className="flex flex-col divide-y divide-gray-200 dark:divide-gray-800">
        {planned.map(({ level, plan, names, first, error }) => {
          const name = label(level, locale);
          const capacityError = names
            .map((_, i) => failure?.fieldErrors?.[`classes[${first + i}].capacity`])
            .find(Boolean);
          return (
            <li
              key={level.id}
              data-testid={`plan-${level.shortCode}`}
              className="grid grid-cols-2 gap-3 py-4 first:pt-0 md:grid-cols-[1.2fr_7rem_8rem_2fr] md:gap-4"
            >
              <span className="col-span-2 font-medium text-gray-800 md:col-span-1 md:pt-2.5 dark:text-white/90">
                {name}
              </span>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`count-${level.id}`} className="md:sr-only">
                  {t('classes.count')}
                  <span className="sr-only"> — {name}</span>
                </Label>
                <Input
                  id={`count-${level.id}`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={MAX_CLASSES_PER_LEVEL}
                  value={plan.count}
                  onChange={(e) => setPlan(level.id, { count: e.target.value })}
                  aria-invalid={error ? true : undefined}
                  dir="ltr"
                  data-testid={`plan-count-${level.shortCode}`}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`capacity-${level.id}`} className="md:sr-only">
                  {t('classes.places')}
                  <span className="sr-only"> — {name}</span>
                </Label>
                <Input
                  id={`capacity-${level.id}`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={200}
                  value={plan.capacity}
                  onChange={(e) => setPlan(level.id, { capacity: e.target.value })}
                  aria-invalid={capacityError ? true : undefined}
                  dir="ltr"
                  data-testid={`plan-capacity-${level.shortCode}`}
                />
                <FieldErrorText code={capacityError} />
              </div>
              <div className="col-span-2 flex flex-col gap-1.5 md:col-span-1">
                <ul className="flex flex-wrap items-start gap-1.5 md:pt-1.5">
                  {saved[level.id]?.map((c) => (
                    <li
                      key={c.id}
                      data-testid="plan-existing"
                      className="rounded-lg border border-gray-200 px-2.5 py-1 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-400"
                    >
                      <bdi dir="ltr">{c.name}</bdi>
                    </li>
                  ))}
                  {names.map((value, i) => {
                    const rowError =
                      failure?.fieldErrors?.[`classes[${first + i}].name`] ??
                      (duplicates.has(first + i) ? 'class.duplicateName' : undefined);
                    return (
                      <li key={i} data-testid="plan-class" className="flex flex-col gap-1">
                        {naming ? (
                          <Input
                            aria-label={`${t('classes.name')} ${i + 1} — ${name}`}
                            value={value}
                            onChange={(e) =>
                              setPlan(level.id, {
                                names: { ...plan.names, [i]: e.target.value },
                              })
                            }
                            aria-invalid={rowError ? true : undefined}
                            maxLength={30}
                            dir="ltr"
                            className="h-9 w-28"
                            data-testid={`plan-name-${level.shortCode}-${i}`}
                          />
                        ) : (
                          <span
                            className={
                              rowError
                                ? 'rounded-lg bg-red-50 px-2.5 py-1 text-sm font-medium text-red-700 dark:bg-red-500/10 dark:text-red-400'
                                : 'rounded-lg bg-brand-50 px-2.5 py-1 text-sm font-medium text-brand-600 dark:bg-brand-500/12 dark:text-brand-400'
                            }
                          >
                            <bdi dir="ltr">{value}</bdi>
                          </span>
                        )}
                        <FieldErrorText code={rowError} testId="plan-name-error" />
                      </li>
                    );
                  })}
                </ul>
                <FieldErrorText code={error} testId={`plan-error-${level.shortCode}`} />
              </div>
            </li>
          );
        })}
      </ul>

      <p className="text-sm font-medium text-gray-800 dark:text-white/90" data-testid="plan-total">
        {t('classes.total', { count: rows.length })}
        {places > 0 && ` · ${t('classes.totalPlaces', { count: places })}`}
      </p>

      <details
        className="rounded-xl border border-gray-200 p-4 dark:border-gray-800"
        open={naming}
        onToggle={(e) => setNaming(e.currentTarget.open)}
      >
        <summary
          className="cursor-pointer text-sm font-medium text-brand-600 dark:text-brand-400"
          data-testid="plan-naming"
        >
          {t('classes.changeNames')}
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-sm text-gray-600 dark:text-gray-400">{t('classes.changeNamesHint')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="plan-pattern">{t('classes.names')}</Label>
              <NativeSelect
                id="plan-pattern"
                value={custom ? 'custom' : state.pattern}
                onChange={(e) =>
                  setState((s) => ({
                    // A new way of naming replaces the names typed one by one.
                    levels: Object.fromEntries(
                      Object.entries(s.levels).map(([id, p]) => [id, { ...p, names: undefined }]),
                    ),
                    custom: e.target.value === 'custom',
                    pattern: e.target.value === 'custom' ? s.pattern : e.target.value,
                  }))
                }
                data-testid="plan-pattern"
              >
                <option value={CLASS_PATTERNS[0]}>{t('classes.styleNumbers')}</option>
                <option value={CLASS_PATTERNS[1]}>{t('classes.styleLetters')}</option>
                <option value="custom">{t('classes.styleCustom')}</option>
              </NativeSelect>
            </div>
            {custom && (
              <FieldText
                id="plan-custom"
                label={t('classes.pattern')}
                hint={t('classes.patternHint')}
                value={state.pattern}
                onValueChange={(pattern) => setState((s) => ({ ...s, pattern }))}
                dir="ltr"
                data-testid="plan-custom"
              />
            )}
          </div>
        </div>
      </details>

      <WizardNav
        mode="wizard"
        previousHref={previousHref}
        pending={pending}
        nextLabel={
          rows.length > 0 ? t('classes.createAndContinue', { count: rows.length }) : undefined
        }
      />
    </form>
  );
}
