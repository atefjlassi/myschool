'use client';

import { useTranslations } from 'next-intl';
import { FieldSelect } from '@/components/FieldSelect';
import { FieldErrorText } from '@/components/FieldMessages';
import { ChoiceLabel } from '@/components/ChoiceLabel';
import { Field, FieldLegend, FieldSet } from '@/components/ui/field';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ALL_SCHOOLS, NO_PLACE } from '../place';
import type { StaffScope } from '../types';

/**
 * The place when there is nothing to choose, else null: the only school this user may choose. An organization without
 * any school yet gives "all the schools".
 */
export function onlyPlace({ schools, allSchools, severalSchools }: StaffScope): string | null {
  if (schools.length === 1 && !(allSchools && severalSchools)) return schools[0].id;
  return schools.length === 0 ? ALL_SCHOOLS : null;
}

/** What a new access starts with: no role, and no school when there are several (AC-8). */
export const emptyAccess = (scope: StaffScope) => ({
  role: '',
  place: onlyPlace(scope) ?? NO_PLACE,
});

/** Role, with one line that says what it may do, and school. */
export function AccessFields({
  scope,
  role,
  place,
  onRoleChange,
  onPlaceChange,
  errors = {},
}: {
  scope: StaffScope;
  role: string;
  place: string;
  onRoleChange: (role: string) => void;
  onPlaceChange: (place: string) => void;
  errors?: Record<string, string>;
}) {
  const t = useTranslations('staff');
  const tRoles = useTranslations('roles');
  const only = onlyPlace(scope);
  return (
    <>
      <FieldSet data-invalid={errors.role ? true : undefined}>
        <FieldLegend variant="label">{t('form.role')}</FieldLegend>
        <RadioGroup
          name="role"
          value={role}
          onValueChange={(value) => {
            onRoleChange(String(value));
            // F-111 AC-2: a teacher is always in one school.
            if (value === 'TEACHER' && place === ALL_SCHOOLS) onPlaceChange(NO_PLACE);
          }}
          aria-describedby={errors.role ? 'staff-role-error' : undefined}
          aria-label={t('form.role')}
        >
          {scope.roles.map((r) => (
            <ChoiceLabel key={r} className="items-start py-3" data-testid={`staff-role-${r}`}>
              <RadioGroupItem
                value={r}
                className="mt-0.5"
                aria-invalid={errors.role ? true : undefined}
              />
              <span className="flex flex-col gap-0.5">
                <span className="font-medium">{tRoles(r)}</span>
                <span className="text-muted-foreground">{t(`form.roleHelp.${r}`)}</span>
              </span>
            </ChoiceLabel>
          ))}
        </RadioGroup>
        <FieldErrorText
          id="staff-role-error"
          code={errors.role}
          message={t('form.roleMissing')}
          testId="staff-role-error"
        />
      </FieldSet>
      {only === null ? (
        <FieldSelect
          id="staff-place"
          label={t('form.school')}
          placeholder={t('form.chooseSchool')}
          value={place}
          onValueChange={onPlaceChange}
          error={errors.place}
          errorMessage={t('form.schoolMissing')}
          options={[
            ...(scope.allSchools && role !== 'TEACHER'
              ? [{ value: ALL_SCHOOLS, label: t('allSchools') }]
              : []),
            ...scope.schools.map((s) => ({ value: s.id, label: s.label })),
          ]}
          data-testid="staff-place"
        />
      ) : (
        scope.severalSchools &&
        scope.schools.length === 1 && (
          <Field data-testid="staff-place-only">
            <span className="font-medium">{t('form.school')}</span>
            <bdi>{scope.schools[0].label}</bdi>
          </Field>
        )
      )}
    </>
  );
}
