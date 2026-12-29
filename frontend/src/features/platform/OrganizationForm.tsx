'use client';

import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { FieldGroup, FieldLegend, FieldSet } from '@/components/ui/field';
import { ActionErrorMessage } from './ActionErrorMessage';
import type { OrganizationFormState } from './action-state';
import type { OrganizationField, OrganizationFormValues } from './schemas';
import { TextField } from './TextField';

type Action = (state: OrganizationFormState, formData: FormData) => Promise<OrganizationFormState>;

/**
 * Create / edit form (AC-1, §5.1). Validation and API errors come back from the Server Action:
 * field codes next to the inputs, other codes on top. FR and AR fields side by side, AR in RTL.
 * In edit mode the rendered values travel as `initial` so the action sends a merge PATCH with
 * the changed fields only, plus `version`.
 */
export function OrganizationForm({
  action,
  mode,
  defaults = {},
  version,
  slugEditable = false,
  cancelHref,
}: {
  action: Action;
  mode: 'create' | 'edit';
  defaults?: OrganizationFormValues;
  version?: number;
  /** Slug input, only while TRIAL (§2.2). */
  slugEditable?: boolean;
  cancelHref: string;
}) {
  const t = useTranslations('platform.form');
  const [state, formAction, pending] = useActionState(action, {});
  const values = state.values ?? defaults;
  const err = (field: OrganizationField) => state.fieldErrors?.[field];
  const value = (field: OrganizationField) => values[field] ?? '';

  return (
    <form action={formAction} noValidate data-testid="organization-form" className="max-w-3xl">
      <Card>
        <CardContent className="flex flex-col gap-6">
          <ActionErrorMessage code={state.code} trigger={state} testId="organization-form-error" />
          {mode === 'edit' && (
            <>
              <input type="hidden" name="version" value={version ?? 0} />
              <input type="hidden" name="initial" value={JSON.stringify(defaults)} />
            </>
          )}

          <FieldSet>
            <FieldLegend>{t('sections.legal')}</FieldLegend>
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <TextField
                name="legalNameFr"
                label={t('fields.legalNameFr')}
                error={err('legalNameFr')}
                defaultValue={value('legalNameFr')}
                maxLength={200}
                required
              />
              <TextField
                name="legalNameAr"
                label={t('fields.legalNameAr')}
                error={err('legalNameAr')}
                defaultValue={value('legalNameAr')}
                maxLength={200}
                dir="rtl"
                lang="ar"
                optional
              />
              <TextField
                name="taxId"
                label={t('fields.taxId')}
                error={err('taxId')}
                defaultValue={value('taxId')}
                maxLength={20}
                optional
              />
              {slugEditable && (
                <TextField
                  name="slug"
                  label={t('fields.slug')}
                  error={err('slug')}
                  hint={t('hints.slug')}
                  defaultValue={value('slug')}
                  maxLength={63}
                  dir="ltr"
                />
              )}
            </FieldGroup>
          </FieldSet>

          <FieldSet>
            <FieldLegend>{t('sections.contact')}</FieldLegend>
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <TextField
                name="phone"
                type="tel"
                label={t('fields.phone')}
                error={err('phone')}
                hint={t('hints.phone')}
                defaultValue={value('phone')}
                dir="ltr"
                required
              />
              <TextField
                name="email"
                type="email"
                label={t('fields.email')}
                error={err('email')}
                defaultValue={value('email')}
                maxLength={320}
                dir="ltr"
                optional
              />
              <TextField
                name="addressFr"
                label={t('fields.addressFr')}
                error={err('addressFr')}
                defaultValue={value('addressFr')}
                maxLength={300}
                optional
              />
              <TextField
                name="addressAr"
                label={t('fields.addressAr')}
                error={err('addressAr')}
                defaultValue={value('addressAr')}
                maxLength={300}
                dir="rtl"
                lang="ar"
                optional
              />
            </FieldGroup>
          </FieldSet>

          <FieldSet>
            <FieldLegend>{t('sections.plan')}</FieldLegend>
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <TextField
                name="planMaxStudents"
                type="number"
                inputMode="numeric"
                min={1}
                max={100000}
                label={t('fields.planMaxStudents')}
                error={err('planMaxStudents')}
                defaultValue={value('planMaxStudents')}
                required
              />
              <TextField
                name="planExpiresOn"
                type="date"
                label={t('fields.planExpiresOn')}
                error={err('planExpiresOn')}
                defaultValue={value('planExpiresOn')}
                required
              />
            </FieldGroup>
          </FieldSet>
        </CardContent>
        <CardFooter className="flex-wrap gap-2">
          <Button type="submit" disabled={pending} data-testid="organization-submit">
            {pending ? t('saving') : mode === 'create' ? t('submitCreate') : t('submitEdit')}
          </Button>
          <NextLink className={buttonVariants({ variant: 'outline' })} href={cancelHref}>
            {t('cancel')}
          </NextLink>
        </CardFooter>
      </Card>
    </form>
  );
}
