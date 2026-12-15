'use client';

import { useTranslations } from 'next-intl';
import { useActionState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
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
    <form
      action={formAction}
      noValidate
      data-testid="invite-owner-form"
      className="flex flex-col gap-3 rounded-lg border bg-card p-4"
    >
      <h3 className="font-semibold">{t('title')}</h3>
      {disabled && <p className="text-sm text-muted-foreground">{t('unavailable')}</p>}
      <ActionErrorMessage code={state.code} testId="invite-error" />
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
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
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="field-language">{t('language')}</Label>
          <NativeSelect
            id="field-language"
            name="language"
            defaultValue={state.values?.language || 'fr'}
            disabled={disabled}
          >
            <option value="fr">{t('languages.fr')}</option>
            <option value="ar">{t('languages.ar')}</option>
          </NativeSelect>
        </div>
        <Button type="submit" disabled={disabled || pending} data-testid="invite-submit">
          {pending ? t('sending') : t('submit')}
        </Button>
      </div>
    </form>
  );
}
