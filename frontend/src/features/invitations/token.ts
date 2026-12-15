/** Invitation token format (256-bit, base64url without padding: 43 characters). */
export const INVITATION_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function isInvitationToken(value: unknown): value is string {
  return typeof value === 'string' && INVITATION_TOKEN.test(value);
}

/** Accept page of an invitation (target of "I already have an account" and of Keycloak). */
export function acceptPath(locale: string, token: string): string {
  return `/${locale}/invitations/${token}/accept`;
}

/** `/auth/login` with the accept page as `returnTo` (AC-4). */
export function loginToAcceptHref(locale: string, token: string): string {
  return `/auth/login?returnTo=${encodeURIComponent(acceptPath(locale, token))}`;
}
