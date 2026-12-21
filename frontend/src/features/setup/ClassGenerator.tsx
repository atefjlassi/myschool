'use client';

import { Trash2Icon, WandSparklesIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { createClasses } from './actions';
import { label } from './catalog-label';
import {
  DEFAULT_CLASS_PATTERN,
  duplicateIndexes,
  generateClassNames,
  MAX_CLASSES_PER_LEVEL,
} from './class-names';
import { FieldErrorText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import type { ClassRowValues } from './schemas';
import type { OfferedLevel, SchoolClass } from './types';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import { useSetupAction } from './use-setup-action';
import { WizardNav } from './WizardNav';

type LevelConfig = { count: string; pattern: string; capacity: string };
type GeneratorState = { config: Record<string, LevelConfig>; rows: ClassRowValues[] };

/**
 * Step 5 / Settings "Classes" (AC-7, design §6.4/§8.4): one row per active offered level (count,
 * pattern `{code}{n}` or `{letter}`, optional capacity); "Générer" fills an editable list
 * (rename, capacity, remove) posted as one atomic batch. Numbering continues after the existing
 * classes. Duplicates are flagged here (UX) and by the API (`classes[i].name`).
 */
export function ClassGenerator({
  tenantId,
  mode,
  establishmentId,
  academicYearId,
  levels,
  existing,
  previousHref,
  action,
}: {
  tenantId: string;
  mode: 'wizard' | 'settings';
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
  const countOf = useMemo(() => {
    const out: Record<string, number> = {};
    for (const c of existing) out[c.offeredLevelId] = (out[c.offeredLevelId] ?? 0) + 1;
    return out;
  }, [existing]);
  const initial = useMemo<GeneratorState>(
    () => ({
      config: Object.fromEntries(
        active.map((l) => [
          l.id,
          { count: countOf[l.id] ? '0' : '1', pattern: DEFAULT_CLASS_PATTERN, capacity: '' },
        ]),
      ),
      rows: [],
    }),
    [active, countOf],
  );
  const [state, setState, clearDraft] = useFormDraft(
    draftKey(tenantId, 'classes', academicYearId),
    initial,
  );
  const [configErrors, setConfigErrors] = useState<Record<string, string>>({});
  const { pending, failure, saved, run } = useSetupAction();

  const configOf = (id: string): LevelConfig =>
    state.config[id] ?? { count: '0', pattern: DEFAULT_CLASS_PATTERN, capacity: '' };
  const setConfig = (id: string, field: keyof LevelConfig, value: string) =>
    setState((s) => ({ ...s, config: { ...s.config, [id]: { ...configOf(id), [field]: value } } }));
  const levelLabel = (id: string) => {
    const level = levels.find((l) => l.id === id);
    return level ? label(level, locale) : '';
  };

  const duplicates = duplicateIndexes(
    state.rows.map((r) => r.name),
    existing.map((c) => c.name),
  );

  function generate() {
    const errors: Record<string, string> = {};
    const rows: ClassRowValues[] = [];
    for (const level of active) {
      const config = configOf(level.id);
      const count = Number(config.count || '0');
      const result = generateClassNames(
        config.pattern,
        level.shortCode,
        count,
        (countOf[level.id] ?? 0) + 1,
      );
      if (!result.ok) {
        errors[level.id] = `class.${result.error}`;
        continue;
      }
      for (const name of result.names) {
        rows.push({ offeredLevelId: level.id, name, capacity: config.capacity });
      }
    }
    setConfigErrors(errors);
    if (Object.keys(errors).length === 0) setState((s) => ({ ...s, rows }));
  }

  function setRow(index: number, field: 'name' | 'capacity', value: string) {
    setState((s) => ({
      ...s,
      rows: s.rows.map((r, i) => (i === index ? { ...r, [field]: value } : r)),
    }));
  }

  function removeRow(index: number) {
    setState((s) => ({ ...s, rows: s.rows.filter((_, i) => i !== index) }));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    run(() => action({ tenantId, mode, establishmentId, academicYearId, rows: state.rows }), {
      onSuccess: clearDraft,
    });
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      data-testid="class-generator"
      className="flex flex-col gap-6"
    >
      <FormFeedback failure={failure} saved={saved} testId="classes" />
      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
          {t('classes.generateTitle')}
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('classes.patternHint')}</p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('classes.level')}</TableHead>
              <TableHead>{t('classes.count')}</TableHead>
              <TableHead>{t('classes.pattern')}</TableHead>
              <TableHead>{t('classes.capacity')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {active.map((level) => {
              const config = configOf(level.id);
              return (
                <TableRow key={level.id} data-testid={`generator-row-${level.shortCode}`}>
                  <TableCell className="min-w-48">
                    <span className="block">{label(level, locale)}</span>
                    <span className="text-xs text-gray-500 tabular-nums">
                      {level.shortCode}
                      {countOf[level.id]
                        ? ` · ${t('classes.existingCount', { count: countOf[level.id] })}`
                        : ''}
                    </span>
                    <FieldErrorText
                      code={configErrors[level.id]}
                      testId={`generator-error-${level.shortCode}`}
                    />
                  </TableCell>
                  <TableCell className="w-24">
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={MAX_CLASSES_PER_LEVEL}
                      aria-label={`${t('classes.count')} ${level.shortCode}`}
                      value={config.count}
                      onChange={(e) => setConfig(level.id, 'count', e.target.value)}
                      data-testid={`generator-count-${level.shortCode}`}
                      dir="ltr"
                    />
                  </TableCell>
                  <TableCell className="min-w-40">
                    <Input
                      aria-label={`${t('classes.pattern')} ${level.shortCode}`}
                      value={config.pattern}
                      onChange={(e) => setConfig(level.id, 'pattern', e.target.value)}
                      data-testid={`generator-pattern-${level.shortCode}`}
                      dir="ltr"
                    />
                  </TableCell>
                  <TableCell className="w-28">
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={200}
                      aria-label={`${t('classes.capacity')} ${level.shortCode}`}
                      value={config.capacity}
                      onChange={(e) => setConfig(level.id, 'capacity', e.target.value)}
                      dir="ltr"
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <div>
          <Button type="button" variant="outline" onClick={generate} data-testid="generate-classes">
            <WandSparklesIcon />
            {t('classes.generate')}
          </Button>
        </div>
      </section>

      {state.rows.length > 0 && (
        <section className="flex flex-col gap-3" data-testid="generated-classes">
          <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
            {t('classes.generatedTitle', { count: state.rows.length })}
          </h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('classes.level')}</TableHead>
                <TableHead>{t('classes.name')}</TableHead>
                <TableHead>{t('classes.capacity')}</TableHead>
                <TableHead>
                  <span className="sr-only">{t('common.actions')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.rows.map((row, i) => {
                const error =
                  failure?.fieldErrors?.[`classes[${i}].name`] ??
                  (duplicates.has(i) ? 'class.duplicateName' : undefined);
                return (
                  <TableRow key={i} data-testid="generated-row">
                    <TableCell className="text-gray-500">
                      {levelLabel(row.offeredLevelId)}
                    </TableCell>
                    <TableCell className="min-w-36">
                      <Input
                        aria-label={t('classes.name')}
                        value={row.name}
                        onChange={(e) => setRow(i, 'name', e.target.value)}
                        aria-invalid={error ? true : undefined}
                        maxLength={30}
                        dir="ltr"
                        data-testid={`generated-name-${i}`}
                      />
                      <FieldErrorText code={error} testId={`generated-name-error-${i}`} />
                    </TableCell>
                    <TableCell className="w-28">
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={200}
                        aria-label={t('classes.capacity')}
                        value={row.capacity}
                        onChange={(e) => setRow(i, 'capacity', e.target.value)}
                        dir="ltr"
                      />
                      <FieldErrorText code={failure?.fieldErrors?.[`classes[${i}].capacity`]} />
                    </TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('common.delete')}
                        onClick={() => removeRow(i)}
                        data-testid={`generated-remove-${i}`}
                      >
                        <Trash2Icon />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </section>
      )}

      <WizardNav
        mode={mode}
        previousHref={previousHref}
        pending={pending}
        nextLabel={
          mode === 'settings' ? t('classes.createButton', { count: state.rows.length }) : undefined
        }
      />
    </form>
  );
}
