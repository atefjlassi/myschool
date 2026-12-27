'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useMemo } from 'react';
import type { saveOrganizationProfile } from './actions';
import { FieldText } from '@/components/FieldText';
import { DocumentHeaderPreview } from './DocumentHeaderPreview';
import { FormFeedback } from '@/components/FormFeedback';
import type { OrganizationProfileValues } from './schemas';
import type { OrganizationProfile } from './types';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import { useSetupAction } from './use-setup-action';
import { WarningCallout } from '@/components/WarningCallout';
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

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-base font-semibold text-gray-800 dark:text-white/90">
          {t('organization.legal')}
        </legend>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            {t('organization.legalNameFr')}
          </span>
          <p
            data-testid="legal-name-fr"
            className="flex h-11 items-center rounded-[10px] border border-gray-200 bg-gray-50 px-4 text-sm text-gray-700 dark:border-gray-800 dark:bg-white/3 dark:text-gray-300"
          >
            {profile.legalNameFr}
          </p>
          <p className="text-xs text-gray-600 dark:text-gray-400">
            {t('organization.legalNameFrHint')}
          </p>
        </div>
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
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-base font-semibold text-gray-800 dark:text-white/90">
          {t('organization.contact')}
        </legend>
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
      </fieldset>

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
