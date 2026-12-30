'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useMemo } from 'react';
import { FieldText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import { FormSection, FormSheet } from '@/components/FormSheet';
import { Field, FieldDescription, FieldGroup, FieldTitle } from '@/components/ui/field';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import { WarningCallout } from '@/components/WarningCallout';
import type { saveOrganizationProfile } from './actions';
import { DocumentHeaderPreview } from './DocumentHeaderPreview';
import type { OrganizationProfileValues } from './schemas';
import type { OrganizationProfile } from './types';
import { useSetupAction } from './use-setup-action';
import { WizardNav } from './WizardNav';

function valuesOf(p: OrganizationProfile): OrganizationProfileValues {
  return {
    legalNameAr: p.legalNameAr ?? '',
    taxId: p.taxId ?? '',
    phone: p.phone,
    email: p.email ?? '',
    addressFr: p.addressFr ?? '',
    addressAr: p.addressAr ?? '',
  };
}

/**
 * Step 1 / Settings "Organisation" (design §6.1, §8.4): the owner edits the legal AR name, tax id
 * and contacts; `legalNameFr` is read-only (support changes it, Gate 2 Q2). In Settings the document
 * header is previewed as it is typed. Merge PATCH with the changed fields + `version`.
 */
export function OrganizationProfileForm({
  profile,
  tenantId,
  mode,
  action,
}: {
  profile: OrganizationProfile;
  tenantId: string;
  mode: 'wizard' | 'settings';
  action: typeof saveOrganizationProfile;
}) {
  const t = useTranslations('setup');
  const initial = useMemo(() => valuesOf(profile), [profile]);
  const [values, setValues, clearDraft] = useFormDraft(
    draftKey(tenantId, 'organization', String(profile.version)),
    initial,
  );
  const { pending, failure, saved, run } = useSetupAction();
  const err = (field: keyof OrganizationProfileValues) => failure?.fieldErrors?.[field];
  const set = (field: keyof OrganizationProfileValues) => (value: string) =>
    setValues((v) => ({ ...v, [field]: value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    run(() => action({ tenantId, mode, version: profile.version, initial, values }), {
      onSuccess: clearDraft,
    });
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      data-testid="organization-profile-form"
      className="flex flex-col gap-6"
    >
      <FormFeedback failure={failure} saved={saved} testId="organization-profile" />
      {!values.legalNameAr.trim() && (
        <WarningCallout testId="warning-legal-name-ar">
          {t('organization.warnLegalNameAr')}
        </WarningCallout>
      )}

      {mode === 'settings' && !values.taxId.trim() && (
        <WarningCallout testId="warning-tax-id">{t('organization.warnTaxId')}</WarningCallout>
      )}

      <FormSheet>
        <FormSection title={t('organization.legal')}>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldTitle>{t('organization.legalNameFr')}</FieldTitle>
              <p
                data-testid="legal-name-fr"
                className="flex min-h-8 items-center rounded-lg border bg-muted/50 px-2.5 py-1 max-md:min-h-11"
              >
                {profile.legalNameFr}
              </p>
              <FieldDescription>{t('organization.legalNameFrHint')}</FieldDescription>
            </Field>
            <FieldText
              id="legalNameAr"
              label={t('organization.legalNameAr')}
              value={values.legalNameAr}
              onValueChange={set('legalNameAr')}
              error={err('legalNameAr')}
              maxLength={200}
              dir="rtl"
              lang="ar"
              optional
            />
            <FieldText
              id="taxId"
              label={t('organization.taxId')}
              value={values.taxId}
              onValueChange={set('taxId')}
              error={err('taxId')}
              maxLength={20}
              dir="ltr"
              optional
            />
          </FieldGroup>
        </FormSection>

        <FormSection title={t('organization.contact')}>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <FieldText
              id="phone"
              type="tel"
              label={t('fields.phone')}
              hint={t('fields.phoneHint')}
              value={values.phone}
              onValueChange={set('phone')}
              error={err('phone')}
              dir="ltr"
              required
            />
            <FieldText
              id="email"
              type="email"
              label={t('fields.email')}
              value={values.email}
              onValueChange={set('email')}
              error={err('email')}
              maxLength={320}
              dir="ltr"
              optional
            />
            <FieldText
              id="addressFr"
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
              id="addressAr"
              label={t('fields.addressAr')}
              value={values.addressAr}
              onValueChange={set('addressAr')}
              error={err('addressAr')}
              maxLength={300}
              dir="rtl"
              lang="ar"
              optional
            />
          </FieldGroup>
        </FormSection>
      </FormSheet>

      {mode === 'settings' && (
        <DocumentHeaderPreview
          data={{
            organizationNameFr: profile.legalNameFr,
            organizationNameAr: values.legalNameAr,
            addressFr: values.addressFr,
            addressAr: values.addressAr,
            phone: values.phone,
            taxId: values.taxId,
          }}
        />
      )}
      <WizardNav mode={mode} pending={pending} />
    </form>
  );
}
