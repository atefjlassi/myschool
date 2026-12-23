'use client';

import { useTranslations } from 'next-intl';
import { FieldSelect } from '@/components/FieldSelect';
import { FieldText } from '@/components/FieldText';
import { FieldTextarea } from '@/components/FieldTextarea';
import { PlacementFields } from '@/features/enrollment/components/PlacementFields';
import type { PlacementData } from '@/features/enrollment/types';
import { LevelPrices } from '@/features/fees/components/LevelPrices';
import { NOTES_MAX, type StudentValues } from '../schemas';
import { GENDERS } from '../types';
import { NamePairs } from './form-bits';

/** Student section shared by the registration and the sibling mode (AC-5…AC-7). */
export function RegistrationStudentFields({
  values,
  onChange,
  errors,
  establishments,
  canSetMatricule,
  nextMatricule,
  placement,
  onPlace,
}: {
  values: StudentValues;
  onChange: (field: keyof StudentValues, value: string) => void;
  errors: Record<string, string>;
  establishments: Array<{ id: string; label: string }>;
  canSetMatricule: boolean;
  nextMatricule: string | null;
  /** Levels and classes of the establishment, once loaded; `null` hides the choice. */
  placement: PlacementData | null;
  onPlace: (levelId: string, classId: string) => void;
}) {
  const t = useTranslations('students');
  const single = establishments.length === 1 ? establishments[0] : null;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('f.namesHelp')}</p>
      <NamePairs idPrefix="s" values={values} onChange={onChange} errors={errors} />
      <div className="grid items-start gap-x-4 gap-y-3.5 sm:grid-cols-2">
        <FieldText
          id="s-birthDate"
          type="date"
          dir="ltr"
          className="text-start"
          label={t('f.birthDate')}
          optional
          value={values.birthDate}
          onValueChange={(v) => onChange('birthDate', v)}
          error={errors.birthDate}
          data-testid="s-birthDate"
        />
        <FieldSelect
          id="s-gender"
          label={t('f.gender')}
          optional
          value={values.gender}
          onValueChange={(v) => onChange('gender', v)}
          placeholder={t('common.choose')}
          options={GENDERS.map((g) => ({ value: g, label: t(`gender.${g}`) }))}
          error={errors.gender}
          data-testid="s-gender"
        />
        {single ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-400">
              {t('f.establishment')}
            </span>
            <span className="text-sm" data-testid="s-establishment-text">
              {single.label}
            </span>
          </div>
        ) : (
          <FieldSelect
            id="s-establishmentId"
            label={t('f.establishment')}
            required
            value={values.establishmentId}
            onValueChange={(v) => onChange('establishmentId', v)}
            placeholder={t('common.choose')}
            options={establishments.map((e) => ({ value: e.id, label: e.label }))}
            error={errors.establishmentId}
            data-testid="s-establishmentId"
          />
        )}
        <Matricule
          values={values}
          onChange={onChange}
          error={errors.matricule}
          canSet={canSetMatricule}
          next={nextMatricule}
        />
      </div>
      {placement && placement.levels.length > 0 && (
        <PlacementFields
          idPrefix="s"
          data={placement}
          levelId={values.levelId ?? ''}
          classId={values.classId ?? ''}
          onChange={onPlace}
          errors={{
            offeredLevelId: errors['enrollment.offeredLevelId'],
            schoolClassId: errors['enrollment.schoolClassId'],
          }}
        />
      )}
      {placement?.year && (single?.id ?? values.establishmentId) && (
        <LevelPrices
          establishmentId={single?.id ?? values.establishmentId}
          year={placement.year}
          levelId={
            placement.levels.some((l) => l.level.id === values.levelId)
              ? (values.levelId ?? '')
              : ''
          }
        />
      )}
      <FieldTextarea
        id="s-notes"
        label={t('f.notes')}
        optional
        value={values.notes}
        onValueChange={(v) => onChange('notes', v)}
        hint={t('f.notesHelp')}
        maxLength={NOTES_MAX}
        error={errors.notes}
        data-testid="s-notes"
      />
    </div>
  );
}

const LINK_BUTTON =
  'min-h-11 self-start text-sm font-medium text-brand-600 underline-offset-4 outline-none hover:underline focus-visible:shadow-focus-ring dark:text-brand-400';

/** Automatic by default; the owner and directors may type another one (AC-7). */
function Matricule({
  values,
  onChange,
  error,
  canSet,
  next,
}: {
  values: StudentValues;
  onChange: (field: keyof StudentValues, value: string) => void;
  error?: string;
  canSet: boolean;
  next: string | null;
}) {
  const t = useTranslations('students');

  /** The clicked button disappears: move the focus to what replaces it. */
  function switchTo(mode: 'auto' | 'manual') {
    onChange('matriculeMode', mode);
    const id = mode === 'manual' ? 's-matricule' : 's-matricule-type';
    setTimeout(() => document.getElementById(id)?.focus());
  }

  if (canSet && values.matriculeMode === 'manual') {
    return (
      <div className="flex flex-col">
        <FieldText
          id="s-matricule"
          label={t('f.matriculeValue')}
          required
          dir="ltr"
          className="text-start"
          value={values.matricule}
          onValueChange={(v) => onChange('matricule', v)}
          hint={t('f.matriculeHelp')}
          error={error}
          maxLength={20}
          data-testid="s-matricule"
        />
        <button
          type="button"
          className={LINK_BUTTON}
          onClick={() => switchTo('auto')}
          data-testid="s-matricule-automatic"
        >
          {t('f.matriculeBack')}
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-gray-700 dark:text-gray-400">
        {t('f.matricule')}
      </span>
      {canSet ? (
        <div className="flex flex-col">
          <span className="text-sm text-gray-800 dark:text-white/90" data-testid="s-matricule-auto">
            {t('f.matriculeAuto', { next: ltr(next ?? '—') })}
          </span>
          <button
            type="button"
            id="s-matricule-type"
            className={LINK_BUTTON}
            onClick={() => switchTo('manual')}
            data-testid="s-matricule-manual"
          >
            {t('f.matriculeManual')}
          </button>
        </div>
      ) : (
        <span className="text-sm text-gray-600 dark:text-gray-400">
          {t('f.matriculeAutoSecretary')}
        </span>
      )}
    </div>
  );
}

/** Left-to-right isolate (LRI…PDI) for a number inside a translated sentence (design §4 notes). */
const ltr = (value: string) => `\u2066${value}\u2069`;
