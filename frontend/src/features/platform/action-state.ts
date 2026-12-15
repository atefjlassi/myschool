import type { OrganizationFormValues } from './schemas';
import type { IssuedInvitation } from './types';

/** Error result of a console Server Action: a translated `errors.codes.*` code and field codes. */
export type ActionError = {
  code?: string;
  fieldErrors?: Record<string, string>;
};

/** `useActionState` state of the organization form (values kept on error: React resets forms). */
export type OrganizationFormState = ActionError & { values?: OrganizationFormValues };

/** `useActionState` state of the invite form; `issued` carries the one-time link. */
export type InviteFormState = ActionError & {
  values?: { email?: string; language?: string };
  issued?: IssuedInvitation;
  /** Changes on every success so the client opens the link dialog once per result. */
  nonce?: number;
};

/** Result of the button actions (status change, resend, revoke). */
export type ButtonActionResult =
  { ok: true; issued?: IssuedInvitation } | { ok: false; code: string };
