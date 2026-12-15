'use client';

import { useCallback, useState } from 'react';
import type { ButtonActionResult, InviteFormState } from './action-state';
import { InvitationLinkDialog } from './InvitationLinkDialog';
import { InvitationList } from './InvitationList';
import { InviteOwnerForm } from './InviteOwnerForm';
import type { InvitationSummary, IssuedInvitation } from './types';

type RefAction = (input: {
  organizationId: string;
  invitationId: string;
}) => Promise<ButtonActionResult>;

/** Invitations section of the organization detail: invite form, list, one-time link dialog. */
export function InvitationsPanel({
  organizationId,
  invitations,
  canInvite,
  invite,
  resend,
  revoke,
}: {
  organizationId: string;
  invitations: InvitationSummary[];
  canInvite: boolean;
  invite: (state: InviteFormState, formData: FormData) => Promise<InviteFormState>;
  resend: RefAction;
  revoke: RefAction;
}) {
  const [issued, setIssued] = useState<IssuedInvitation | null>(null);
  const onIssued = useCallback((value: IssuedInvitation) => setIssued(value), []);
  return (
    <div className="flex flex-col gap-4">
      <InviteOwnerForm action={invite} onIssued={onIssued} disabled={!canInvite} />
      <InvitationList
        organizationId={organizationId}
        invitations={invitations}
        resend={resend}
        revoke={revoke}
        onIssued={onIssued}
      />
      <InvitationLinkDialog issued={issued} onClose={() => setIssued(null)} />
    </div>
  );
}
