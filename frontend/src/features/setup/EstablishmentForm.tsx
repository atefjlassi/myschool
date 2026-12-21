'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { label } from './catalog-label';
import { DocumentHeaderPreview } from './DocumentHeaderPreview';
import { FieldErrorText, FieldText } from '@/components/FieldText';
import type { EstablishmentField, EstablishmentValues } from './schemas';
import type { CatalogCycle } from './types';
import { WarningCallout } from '@/components/WarningCallout';

export const EMPTY_ESTABLISHMENT: EstablishmentValues = {
  nameFr: '',
  nameAr: '',
  cycles: [],
  addressFr: '',
  addressAr: '',
  phone: '',
  directorNameFr: '',
  directorNameAr: '',
  authorizationNumber: '',
};

export type SplitChoice = 'same' | 'split';

/**
 * Establishment fields (step 2, AC-2, design §6.6/§8.4): name FR (required) / AR, cycles from the
 * catalog (≥ 1), contacts, bilingual director name, authorization number, the live document
 * header preview and the AR warnings. With `showSplit` (first creation, ≥ 2 cycles) it asks
 * Decision 1: same director and receipt book for all cycles?
 */
export function EstablishmentForm({
  values,
  onChange,
  cycles,
  organization,
  errors,
  showSplit,
  minSplitCycles = 2,
  split,
  onSplitChange,
  pending,
  onSubmit,
  onCancel,
  submitLabel,
}: {
  values: EstablishmentValues;
  onChange: (values: EstablishmentValues) => void;
  cycles: CatalogCycle[];
  organization: { legalNameFr: string; legalNameAr?: string | null };
  errors?: Record<string, string>;
  showSplit: boolean;
  /** 1 after a partial one-per-cycle creation (the retry may have a single cycle left). */
  minSplitCycles?: number;
  split: SplitChoice;
  onSplitChange: (split: SplitChoice) => void;
  pending: boolean;
  onSubmit: () => void;
  onCancel: () => void;
  submitLabel: string;
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const set = (field: EstablishmentField) => (value: string) =>
    onChange({ ...values, [field]: value });
  const err = (field: string) => errors?.[field];
  const toggleCycle = (code: string, checked: boolean) =>
    onChange({
      ...values,
      cycles: checked ? [...values.cycles, code] : values.cycles.filter((c) => c !== code),
    });
  const splitting = showSplit && values.cycles.length >= minSplitCycles && split === 'split';
  const splitNames = splitting
    ? cycles
        .filter((c) => values.cycles.includes(c.code))
        .map((c) => `${values.nameFr.trim()} — ${c.labelFr}`)
    : [];

  function submit(e: FormEvent) {
    e.preventDefault();
    onSubmit();
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      data-testid="establishment-form"
      className="flex flex-col gap-5"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldText
          id="est-nameFr"
          label={t('establishments.nameFr')}
          value={values.nameFr}
          onValueChange={set('nameFr')}
          error={err('nameFr')}
          maxLength={200}
          dir="ltr"
          lang="fr"
          required
        />
        <FieldText
          id="est-nameAr"
          label={t('establishments.nameAr')}
          value={values.nameAr}
          onValueChange={set('nameAr')}
          error={err('nameAr')}
          maxLength={200}
          dir="rtl"
          lang="ar"
          optional
        />
      </div>

      <fieldset
        className="flex flex-col gap-2"
        aria-describedby={err('cycles') ? 'est-cycles-error' : undefined}
      >
        <legend className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">
          {t('establishments.cycles')}
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {cycles.map((cycle) => (
            <label
              key={cycle.code}
              className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-800"
            >
              <Checkbox
                checked={values.cycles.includes(cycle.code)}
                onChange={(e) => toggleCycle(cycle.code, e.target.checked)}
                aria-invalid={err('cycles') ? true : undefined}
                data-testid={`cycle-${cycle.code}`}
              />
              {label(cycle, locale)}
            </label>
          ))}
        </div>
        <FieldErrorText id="est-cycles-error" code={err('cycles')} testId="est-cycles-error" />
      </fieldset>

      {showSplit && values.cycles.length >= minSplitCycles && (
        <fieldset className="flex flex-col gap-2 rounded-xl border border-brand-200 bg-brand-50/50 p-3 dark:border-brand-500/30 dark:bg-brand-500/10">
          <legend className="px-1 text-sm font-medium text-gray-800 dark:text-white/90">
            {t('establishments.splitQuestion')}
          </legend>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="split"
              checked={split === 'same'}
              onChange={() => onSplitChange('same')}
              data-testid="split-same"
              className="text-brand-500 focus:ring-brand-500/20"
            />
            {t('establishments.splitSame')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="split"
              checked={split === 'split'}
              onChange={() => onSplitChange('split')}
              data-testid="split-per-cycle"
              className="text-brand-500 focus:ring-brand-500/20"
            />
            {t('establishments.splitPerCycle')}
          </label>
          {splitting && (
            <ul
              data-testid="split-names"
              className="ms-6 list-disc text-sm text-gray-600 dark:text-gray-400"
            >
              {splitNames.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          )}
        </fieldset>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <FieldText
          id="est-directorNameFr"
          label={t('establishments.directorNameFr')}
          value={values.directorNameFr}
          onValueChange={set('directorNameFr')}
          error={err('directorNameFr')}
          maxLength={200}
          dir="ltr"
          lang="fr"
          optional
        />
        <FieldText
          id="est-directorNameAr"
          label={t('establishments.directorNameAr')}
          value={values.directorNameAr}
          onValueChange={set('directorNameAr')}
          error={err('directorNameAr')}
          maxLength={200}
          dir="rtl"
          lang="ar"
          optional
        />
        <FieldText
          id="est-addressFr"
          label={t('fields.addressFr')}
          value={values.addressFr}
          onValueChange={set('addressFr')}
          error={err('addressFr')}
          maxLength={300}
          dir="ltr"
          lang="fr"
          optional
        />
        <FieldText
          id="est-addressAr"
          label={t('fields.addressAr')}
          value={values.addressAr}
          onValueChange={set('addressAr')}
          error={err('addressAr')}
          maxLength={300}
          dir="rtl"
          lang="ar"
          optional
        />
        <FieldText
          id="est-phone"
          type="tel"
          label={t('fields.phone')}
          hint={t('fields.phoneHint')}
          value={values.phone}
          onValueChange={set('phone')}
          error={err('phone')}
          dir="ltr"
          optional
        />
        <FieldText
          id="est-authorizationNumber"
          label={t('establishments.authorizationNumber')}
          value={values.authorizationNumber}
          onValueChange={set('authorizationNumber')}
          error={err('authorizationNumber')}
          maxLength={50}
          dir="ltr"
          optional
        />
      </div>

      {(!values.nameAr.trim() || !values.directorNameAr.trim() || !organization.legalNameAr) && (
        <WarningCallout testId="establishment-ar-warning">
          {!values.nameAr.trim() && <span>{t('establishments.warnNameAr')}</span>}
          {!values.directorNameAr.trim() && <span>{t('establishments.warnDirectorNameAr')}</span>}
          {!organization.legalNameAr && <span>{t('establishments.warnLegalNameAr')}</span>}
        </WarningCallout>
      )}

      <DocumentHeaderPreview
        data={{
          organizationNameFr: organization.legalNameFr,
          organizationNameAr: organization.legalNameAr,
          nameFr: values.nameFr,
          nameAr: values.nameAr,
          addressFr: values.addressFr,
          addressAr: values.addressAr,
          phone: values.phone,
          authorizationNumber: values.authorizationNumber,
        }}
      />

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={pending} data-testid="establishment-submit">
          {pending ? t('common.saving') : submitLabel}
        </Button>
      </div>
    </form>
  );
}
