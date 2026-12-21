'use client';

import { CopyIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import type { saveAcademicYear } from './actions';
import { nameOf } from './catalog-label';
import { defaultYearDates, defaultYearLabel } from './current-year';
import { FieldErrorText, FieldText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import { type AcademicYearValues, TERMS_PER_YEAR } from './schemas';
import type { AcademicYear } from './types';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import { useSetupAction } from './use-setup-action';
import { WizardNav } from './WizardNav';

export type CopySource = {
  establishmentId: string;
  nameFr: string;
  nameAr?: string | null;
  year: AcademicYear | null;
};

function valuesOf(year: AcademicYear): AcademicYearValues {
  return {
    label: year.label,
    startDate: year.startDate,
    endDate: year.endDate,
    terms: Array.from({ length: TERMS_PER_YEAR }, (_, i) => {
      const term = year.terms.find((t) => t.ordinal === i + 1);
      return { startDate: term?.startDate ?? '', endDate: term?.endDate ?? '' };
    }),
  };
}

/** New year: label of the current school year, 15 September → 30 June, no term defaults (§8.4). */
export function newYearValues(today: string): AcademicYearValues {
  const label = defaultYearLabel(today);
  const dates = defaultYearDates(label);
  return {
    label,
    startDate: dates?.startDate ?? '',
    endDate: dates?.endDate ?? '',
    terms: Array.from({ length: TERMS_PER_YEAR }, () => ({ startDate: '', endDate: '' })),
  };
}

/**
 * Step 3 / Settings "Années scolaires" (AC-3, AC-4, design §6.2/§8.4): label, dates and the three
 * terms with native date inputs (ISO values, Latin digits). "Copier depuis…" prefills from another
 * establishment's current year; nothing is written until "Suivant"/"Enregistrer".
 */
export function AcademicYearForm({
  tenantId,
  mode,
  establishmentId,
  year,
  today,
  copySources,
  previousHref,
  action,
}: {
  tenantId: string;
  mode: 'wizard' | 'settings';
  establishmentId: string;
  year: AcademicYear | null;
  today: string;
  copySources: CopySource[];
  previousHref?: string | null;
  action: typeof saveAcademicYear;
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const initial = useMemo(() => (year ? valuesOf(year) : newYearValues(today)), [year, today]);
  const [values, setValues, clearDraft] = useFormDraft(
    draftKey(
      tenantId,
      'academic-year',
      establishmentId,
      year ? `${year.id}.${year.version}` : 'new',
    ),
    initial,
  );
  const sources = copySources.filter((s) => s.year);
  const [source, setSource] = useState(sources[0]?.establishmentId ?? '');
  const { pending, failure, saved, run } = useSetupAction();
  const err = (field: string) => failure?.fieldErrors?.[field];

  function setField(field: 'label' | 'startDate' | 'endDate', value: string) {
    setValues((v) => ({ ...v, [field]: value }));
  }

  function setTerm(index: number, field: 'startDate' | 'endDate', value: string) {
    setValues((v) => ({
      ...v,
      terms: v.terms.map((term, i) => (i === index ? { ...term, [field]: value } : term)),
    }));
  }

  function copy() {
    const from = sources.find((s) => s.establishmentId === source)?.year;
    if (from) setValues(valuesOf(from));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    run(
      () =>
        action({
          tenantId,
          mode,
          establishmentId,
          existing: year ? { id: year.id, version: year.version } : null,
          values,
        }),
      { onSuccess: clearDraft },
    );
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      data-testid="academic-year-form"
      className="flex flex-col gap-6"
    >
      <FormFeedback failure={failure} saved={saved} testId="academic-year" />

      {copySources.length > 0 && (
        <div
          data-testid="copy-from"
          className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-gray-50 p-3 sm:flex-row sm:items-end dark:border-gray-800 dark:bg-white/3"
        >
          {sources.length > 0 ? (
            <>
              <div className="flex flex-1 flex-col gap-1.5">
                <Label htmlFor="copy-source">{t('academicYear.copyFrom')}</Label>
                <NativeSelect
                  id="copy-source"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  data-testid="copy-source"
                >
                  {sources.map((s) => (
                    <option key={s.establishmentId} value={s.establishmentId}>
                      {nameOf(s, locale)} ({s.year?.label})
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <Button type="button" variant="outline" onClick={copy} data-testid="copy-apply">
                <CopyIcon />
                {t('academicYear.copy')}
              </Button>
            </>
          ) : (
            <p className="text-sm text-gray-500">{t('academicYear.copyNone')}</p>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <FieldText
          id="year-label"
          label={t('academicYear.label')}
          hint={t('academicYear.labelHint')}
          value={values.label}
          onValueChange={(v) => setField('label', v)}
          error={err('label')}
          maxLength={9}
          dir="ltr"
          inputMode="numeric"
          required
        />
        <FieldText
          id="year-startDate"
          type="date"
          label={t('academicYear.startDate')}
          value={values.startDate}
          onValueChange={(v) => setField('startDate', v)}
          error={err('startDate')}
          dir="ltr"
          required
        />
        <FieldText
          id="year-endDate"
          type="date"
          label={t('academicYear.endDate')}
          value={values.endDate}
          onValueChange={(v) => setField('endDate', v)}
          error={err('endDate')}
          dir="ltr"
          required
        />
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-base font-semibold text-gray-800 dark:text-white/90">
          {t('academicYear.terms')}
        </legend>
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('academicYear.termsHint')}</p>
        <FieldErrorText code={err('terms')} testId="terms-error" />
        {values.terms.map((term, i) => (
          <div
            key={i}
            data-testid={`term-${i + 1}`}
            className="grid gap-3 rounded-xl border border-gray-200 p-3 sm:grid-cols-[10rem_1fr_1fr] sm:items-start dark:border-gray-800"
          >
            <span className="pt-2 text-sm font-medium text-gray-700 dark:text-gray-300">
              {t(`academicYear.termNames.${i + 1}` as 'academicYear.termNames.1')}
            </span>
            <FieldText
              id={`term-${i}-startDate`}
              type="date"
              label={t('academicYear.termStart')}
              value={term.startDate}
              onValueChange={(v) => setTerm(i, 'startDate', v)}
              error={err(`terms[${i}].startDate`) ?? err(`terms[${i}].ordinal`)}
              dir="ltr"
              required
            />
            <FieldText
              id={`term-${i}-endDate`}
              type="date"
              label={t('academicYear.termEnd')}
              value={term.endDate}
              onValueChange={(v) => setTerm(i, 'endDate', v)}
              error={err(`terms[${i}].endDate`)}
              dir="ltr"
              required
            />
          </div>
        ))}
      </fieldset>

      <WizardNav mode={mode} previousHref={previousHref} pending={pending} />
    </form>
  );
}
