'use client';

import { InfoIcon, RotateCcwIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useMemo } from 'react';
import { FieldErrorText, FieldText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import { Button } from '@/components/ui/button';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import type { saveAcademicYear } from './actions';
import { nameOf } from './catalog-label';
import { defaultYearLabel, sameDates, usualDates, yearValues } from './current-year';
import type { AcademicYearValues } from './schemas';
import type { AcademicYear, CatalogSchoolYear } from './types';
import { useSetupAction } from './use-setup-action';
import { WizardNav } from './WizardNav';

/** Another establishment's year, taken over as the starting point (AC-3a). */
export type YearSource = { nameFr: string; nameAr?: string | null; year: AcademicYear };

/**
 * Step 3 / Settings "Année scolaire" (AC-3a, AC-4): label, dates and the three terms with native
 * date inputs (ISO values, Latin digits). A new year is pre-filled from `source`, otherwise from
 * the published national calendar; everything stays editable and nothing is written before saving.
 */
export function AcademicYearForm({
  tenantId,
  mode,
  establishmentId,
  year,
  today,
  calendars,
  source = null,
  takenLabels = [],
  previousHref,
  action,
}: {
  tenantId: string;
  mode: 'wizard' | 'settings';
  establishmentId: string;
  year: AcademicYear | null;
  today: string;
  calendars: CatalogSchoolYear[];
  source?: YearSource | null;
  /** Labels the establishment already has: a new year proposes the next one. */
  takenLabels?: string[];
  previousHref?: string | null;
  action: typeof saveAcademicYear;
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const initial = useMemo<AcademicYearValues>(() => {
    if (year) return yearValues(year);
    if (source) return yearValues(source.year);
    // A default label is always well formed.
    return usualDates(defaultYearLabel(today, takenLabels), calendars)!.values;
  }, [year, source, today, takenLabels, calendars]);
  const [values, setValues, clearDraft] = useFormDraft(
    draftKey(
      tenantId,
      'academic-year',
      establishmentId,
      year ? `${year.id}.${year.version}` : 'new',
    ),
    initial,
  );
  const { pending, failure, saved, run } = useSetupAction();
  const err = (field: string) => failure?.fieldErrors?.[field];

  const usual = usualDates(values.label, calendars);
  const isUsual = !!usual && sameDates(values, usual.values);
  const isCopied = !year && !!source && sameDates(values, yearValues(source.year));

  function setLabel(label: string) {
    setValues((v) => {
      const before = usualDates(v.label, calendars);
      const after = usualDates(label, calendars);
      // Untouched dates follow the label; edited ones are never overwritten.
      if (!year && before && after && sameDates(v, before.values)) return after.values;
      return { ...v, label };
    });
  }

  function setField(field: 'startDate' | 'endDate', value: string) {
    setValues((v) => ({ ...v, [field]: value }));
  }

  function setTerm(index: number, field: 'startDate' | 'endDate', value: string) {
    setValues((v) => ({
      ...v,
      terms: v.terms.map((term, i) => (i === index ? { ...term, [field]: value } : term)),
    }));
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

  const note = isCopied
    ? t('academicYear.copied', { name: nameOf(source!, locale) })
    : year || !usual
      ? null
      : usual.published
        ? isUsual
          ? t('academicYear.usual')
          : null
        : t('academicYear.notPublished', { label: values.label });

  return (
    <form
      onSubmit={submit}
      noValidate
      data-testid="academic-year-form"
      className="flex flex-col gap-6"
    >
      <FormFeedback failure={failure} saved={saved} testId="academic-year" />
      {note && (
        <p
          data-testid="year-note"
          className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200"
        >
          <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          {note}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <FieldText
          id="year-label"
          label={t('academicYear.label')}
          hint={t('academicYear.labelHint')}
          value={values.label}
          onValueChange={setLabel}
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
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('academicYear.termsHint')}</p>
        <FieldErrorText code={err('terms')} testId="terms-error" />
        {values.terms.map((term, i) => (
          <div
            key={i}
            data-testid={`term-${i + 1}`}
            className="grid gap-3 rounded-xl border border-gray-200 p-3 sm:grid-cols-[10rem_1fr_1fr] sm:items-start dark:border-gray-800"
          >
            <span className="text-sm font-medium text-gray-700 sm:pt-8 dark:text-gray-300">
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
      {usual?.published && !isUsual && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setValues(usual.values)}
          data-testid="year-usual"
        >
          <RotateCcwIcon aria-hidden />
          {t('academicYear.useUsual')}
        </Button>
      )}

      <WizardNav mode={mode} previousHref={previousHref} pending={pending} />
    </form>
  );
}
