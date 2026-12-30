'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useEffect, useRef } from 'react';
import { FieldAction } from '@/components/FieldAction';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { SelectInput } from '@/components/SelectInput';
import { ActionErrorMessage } from './ActionErrorMessage';
import type { InviteFormState } from './action-state';
import { TextField } from './TextField';
import type { IssuedInvitation } from './types';

type Action = (state: InviteFormState, formData: FormData) => Promise<InviteFormState>;

/** AC-2: invite the owner by email; the email language is FR or AR. */
export function InviteOwnerForm({
  action,
  onIssued,
  disabled = false,
}: {
  action: Action;
  onIssued: (issued: IssuedInvitation) => void;
  /** Organization not TRIAL/ACTIVE: the API would answer `invitation.organizationUnavailable`. */
  disabled?: boolean;
}) {
  const t = useTranslations('platform.invitations.form');
  const [state, formAction, pending] = useActionState(action, {});
  const shown = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (state.issued && state.nonce !== shown.current) {
      shown.current = state.nonce;
      onIssued(state.issued);
    }
  }, [state, onIssued]);

  return (
    <form action={formAction} noValidate data-testid="invite-owner-form">
      <Card>
        <CardHeader>
          <CardTitle>
            <h3>{t('title')}</h3>
          </CardTitle>
          {disabled && <CardDescription>{t('unavailable')}</CardDescription>}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ActionErrorMessage code={state.code} trigger={state} testId="invite-error" />
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem_auto] sm:items-start">
            <TextField
              name="email"
              type="email"
              label={t('email')}
              error={state.fieldErrors?.email}
              defaultValue={state.issued ? '' : (state.values?.email ?? '')}
              maxLength={320}
              dir="ltr"
              disabled={disabled}
              required
            />
            <Field>
              <FieldLabel htmlFor="field-language">{t('language')}</FieldLabel>
              <SelectInput
                id="field-language"
                name="language"
                className="w-full"
                defaultValue={state.values?.language || 'fr'}
                disabled={disabled}
                options={[
                  { value: 'fr', label: t('languages.fr') },
                  { value: 'ar', label: t('languages.ar') },
                ]}
              />
            </Field>
            <FieldAction>
              <Button type="submit" disabled={disabled || pending} data-testid="invite-submit">
                {pending ? t('sending') : t('submit')}
              </Button>
            </FieldAction>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
