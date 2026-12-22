'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { FieldText } from '@/components/FieldText';
import { cn } from '@/lib/utils';

/**
 * Form helpers of F-102: field ids from API paths, field-specific error copy, the FR/AR name
 * pairs (one group per script: FR then AR, AR inputs `dir="rtl" lang="ar"` whatever the UI
 * language) and the error summary (design §6: `role="alert"`, takes focus, links to the fields).
 */
export type NameValues = {
  lastNameFr: string;
  firstNameFr: string;
  lastNameAr: string;
  firstNameAr: string;
};

/** `guardians[1].phone` → `g1-phone`; `student.birthDate` → `s-birthDate`; else the path. */
export function fieldIdOf(path: string): string {
  const g = /^guardians\[(\d+)\]\.(\w+)$/.exec(path);
  if (g) return `g${g[1]}-${g[2]}`;
  const s = /^student\.(\w+)$/.exec(path);
  if (s) return `s-${s[1]}`;
  if (path === 'student.enrollment.offeredLevelId') return 's-level';
  if (path === 'student.enrollment.schoolClassId') return 's-class';
  return path;
}

/** Translated field error, with the design's field-specific wording for `validation.required`. */
export function useFieldMessage() {
  const t = useTranslations('students');
  const tf = useTranslations('errors.fields');
  return (field: string, code: string): string => {
    if (code === 'validation.required') {
      if (field.endsWith('relationship')) return t('f.relationshipRequired');
      if (field.endsWith('archivedOn')) return t('archive.dateRequired');
      if (field.endsWith('reason')) return t('archive.reasonRequired');
      if (field.endsWith('targetFamilyId')) return t('move.pick');
    }
    return tf.has(code) ? tf(code as 'validation.invalid') : tf('validation.invalid');
  };
}

/** Errors of one person: `{ lastNameFr: code }` from `{ 'guardians[0].lastNameFr': code }`. */
export function errorsUnder(errors: Record<string, string> | undefined, prefix: string) {
  const out: Record<string, string> = {};
  for (const [field, code] of Object.entries(errors ?? {})) {
    if (field.startsWith(prefix)) out[field.slice(prefix.length)] = code;
  }
  return out;
}

export function NamePairs({
  idPrefix,
  values,
  onChange,
  errors = {},
}: {
  idPrefix: string;
  values: NameValues;
  onChange: (field: keyof NameValues, value: string) => void;
  errors?: Record<string, string>;
}) {
  const t = useTranslations('students');
  const pair = (script: 'Fr' | 'Ar') => {
    const ar = script === 'Ar';
    const attrs = ar
      ? ({ dir: 'rtl', lang: 'ar' } as const)
      : ({ dir: 'ltr', lang: 'fr' } as const);
    return (
      <fieldset className="min-w-0 rounded-xl border border-gray-200 px-3.5 pt-1.5 pb-3.5 dark:border-gray-800">
        <legend className="px-1.5 text-xs font-medium text-gray-600 dark:text-gray-400">
          {ar ? t('reg.namesAr') : t('reg.namesFr')}
        </legend>
        <div className="grid gap-3 min-[420px]:grid-cols-2">
          {(['lastName', 'firstName'] as const).map((part) => {
            const field = `${part}${script}` as keyof NameValues;
            return (
              <FieldText
                key={field}
                id={`${idPrefix}-${field}`}
                label={t(`detail.${part}`)}
                value={values[field]}
                onValueChange={(v) => onChange(field, v)}
                error={errors[field]}
                maxLength={100}
                autoComplete="off"
                className={cn(ar && 'text-start')}
                data-testid={`${idPrefix}-${field}`}
                {...attrs}
              />
            );
          })}
        </div>
      </fieldset>
    );
  };
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {pair('Fr')}
      {pair('Ar')}
    </div>
  );
}

/** Red summary of field errors (design §3.3 "field errors"); focuses itself when it appears. */
export function ErrorSummary({
  errors,
  who,
  fieldLabel,
  focusKey,
}: {
  errors: Record<string, string>;
  /** "Tuteur 1", "Élève"… for a path, or `null` when the path names no person. */
  who: (path: string) => string | null;
  fieldLabel: (path: string) => string | null;
  /** Changes on each failed submit, so the summary takes focus again. */
  focusKey: unknown;
}) {
  const t = useTranslations('students');
  const message = useFieldMessage();
  const ref = useRef<HTMLDivElement>(null);
  const entries = Object.entries(errors);
  const shown = entries.length > 0;
  // Focus on each failed submit (and when the summary first appears after an async save).
  useEffect(() => {
    if (shown) ref.current?.focus();
  }, [focusKey, shown]);
  if (entries.length === 0) return null;
  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      data-testid="error-summary"
      className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 outline-none focus-visible:ring-3 focus-visible:ring-red-500/20 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400"
    >
      <p className="font-medium">{t('common.fixErrors')}</p>
      <ul className="list-disc ps-5">
        {entries.map(([path, code]) => {
          const person = who(path);
          const field = fieldLabel(path);
          const msg = message(path, code);
          const text = person && field ? t('summary.item', { who: person, field, msg }) : msg;
          return (
            <li key={path}>
              <a
                href={`#${fieldIdOf(path)}`}
                className="underline"
                onClick={(e) => {
                  const el = document.getElementById(fieldIdOf(path));
                  if (el) {
                    e.preventDefault();
                    el.focus();
                  }
                }}
              >
                {text}
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
