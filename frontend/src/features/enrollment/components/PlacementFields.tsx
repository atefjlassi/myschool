'use client';

import { levelHue } from '../level-hue';
import { useLocale, useTranslations } from 'next-intl';
import { FieldSelect } from '@/components/FieldSelect';
import { WarningCallout } from '@/components/WarningCallout';
import { FieldDescription, FieldLegend, FieldSet } from '@/components/ui/field';
import { label } from '@/features/setup/catalog-label';
import { alternative, placesOf } from '../places';
import type { ClassOverviewLevel, PlacementData } from '../types';
import { useBff, type BffState } from '../use-bff';

/** Levels and classes of an establishment (its current year unless `academicYearId`). */
export function usePlacementData(
  establishmentId: string | null | undefined,
  academicYearId?: string,
  reloadKey = 0,
): BffState<PlacementData> {
  return useBff<PlacementData>(
    '/bff/class-overview',
    establishmentId ? { establishmentId, ...(academicYearId ? { academicYearId } : {}) } : null,
    { reloadKey },
  );
}

/** Left-to-right isolate: the text of a choice takes no markup. */
const ltr = (value: string) => `\u2066${value}\u2069`;

/** Option text "7B2 · 6 places libres". */
export function useClassLabel() {
  const t = useTranslations('enrollment');
  return (c: ClassOverviewLevel['classes'][number]) => {
    const places = placesOf(c);
    const text =
      places.kind === 'unlimited'
        ? t('places.unlimited')
        : places.kind === 'free'
          ? t('places.free', { n: places.n })
          : places.kind === 'full'
            ? t('places.full')
            : t('places.over', { n: places.n });
    return `${ltr(c.name)} · ${text}`;
  };
}

/**
 * True when putting `added` students in the class goes over its number of places: the warning is
 * shown and saving confirms it (AC-6).
 */
export function isOverCapacity(
  levels: readonly ClassOverviewLevel[],
  levelId: string,
  classId: string,
  added = 1,
): boolean {
  const c = levels.find((l) => l.level.id === levelId)?.classes.find((x) => x.id === classId);
  return !!c && placesOf(c, added).kind === 'over';
}

/** "7B1 aura 33 élèves pour 30 places", with another class that has room. Never blocks. */
export function CapacityWarning({
  level,
  classId,
  added = 1,
}: {
  level: ClassOverviewLevel | undefined;
  classId: string;
  added?: number;
}) {
  const t = useTranslations('enrollment');
  const c = level?.classes.find((x) => x.id === classId);
  if (!level || !c || placesOf(c, added).kind !== 'over') return null;
  const other = alternative(level.classes, classId, added);
  return (
    <div role="status">
      <WarningCallout testId="capacity-warning">
        <strong className="font-medium">
          {t('capacity.title', {
            name: ltr(c.name),
            n: c.studentCount + added,
            max: c.capacity ?? 0,
          })}
        </strong>
        <span>
          {other
            ? t('capacity.other', { name: ltr(other.name), n: other.free })
            : t('capacity.continue')}
        </span>
      </WarningCallout>
    </div>
  );
}

/** Optional level then class, for the registration and the change of establishment (AC-5, AC-12). */
export function PlacementFields({
  idPrefix,
  data,
  levelId,
  classId,
  onChange,
  errors = {},
}: {
  idPrefix: string;
  data: PlacementData;
  levelId: string;
  classId: string;
  onChange: (levelId: string, classId: string) => void;
  /** By API field: `offeredLevelId`, `schoolClassId`. */
  errors?: { offeredLevelId?: string; schoolClassId?: string };
}) {
  const t = useTranslations('enrollment');
  const locale = useLocale();
  const classLabel = useClassLabel();
  const level = data.levels.find((l) => l.level.id === levelId);
  return (
    <FieldSet className="min-w-0" data-testid={`${idPrefix}-placement`}>
      <FieldLegend variant="label" className="mb-0">
        {t('fields.title', { year: ltr(data.year?.label ?? '') })}{' '}
        <span className="font-normal text-muted-foreground">({t('fields.optional')})</span>
      </FieldLegend>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <FieldSelect
          id={`${idPrefix}-level`}
          label={t('fields.level')}
          value={level ? levelId : ''}
          onValueChange={(v) => onChange(v, '')}
          placeholder={t('fields.noLevel')}
          options={data.levels.map((l) => ({
            value: l.level.id,
            label: label(l.level, locale),
            hue: levelHue(l.level.shortCode),
          }))}
          error={errors.offeredLevelId}
          data-testid={`${idPrefix}-level`}
        />
        <FieldSelect
          id={`${idPrefix}-class`}
          label={t('fields.class')}
          value={level ? classId : ''}
          onValueChange={(v) => onChange(levelId, v)}
          placeholder={t('withoutClass')}
          disabled={!level}
          options={(level?.classes ?? []).map((c) => ({
            value: c.id,
            label: classLabel(c),
            hue: level && levelHue(level.level.shortCode),
          }))}
          error={errors.schoolClassId}
          data-testid={`${idPrefix}-class`}
        />
      </div>
      <CapacityWarning level={level} classId={classId} />
      <FieldDescription>{t('fields.later')}</FieldDescription>
    </FieldSet>
  );
}
