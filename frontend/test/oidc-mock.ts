// vi.mock factory for `openid-client`: real implementation, but discovery returns a static
// configuration (no network) and the grants are spies the test controls.
import { vi } from 'vitest';
import { SERVER_METADATA } from './auth-fixtures';

export const oidcSpies = {
  discovery: vi.fn(),
  authorizationCodeGrant: vi.fn(),
  refreshTokenGrant: vi.fn(),
};

export async function openidClientMock(importOriginal: () => Promise<unknown>) {
  const actual = (await importOriginal()) as typeof import('openid-client');
  oidcSpies.discovery.mockImplementation(
    async (
      _issuer: URL,
      clientId: string,
      secret: string,
      _auth: unknown,
      options?: { execute?: Array<(c: InstanceType<typeof actual.Configuration>) => void> },
    ) => {
      const config = new actual.Configuration(SERVER_METADATA, clientId, secret);
      for (const fn of options?.execute ?? []) fn(config);
      return config;
    },
  );
  return {
    ...actual,
    discovery: oidcSpies.discovery,
    authorizationCodeGrant: oidcSpies.authorizationCodeGrant,
    refreshTokenGrant: oidcSpies.refreshTokenGrant,
  };
}

/** A token response as openid-client returns it (with the `claims()` helper). */
export function tokenResponse(fields: {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
  refresh_expires_in?: number;
  sub?: string;
  /** ID-token `locale` claim (F-007 §4); omitted when undefined. */
  locale?: unknown;
}) {
  const { sub = 'user-1', locale, ...rest } = fields;
  return {
    token_type: 'bearer',
    expires_in: 300,
    refresh_expires_in: 28_800,
    ...rest,
    claims: () =>
      rest.id_token ? { sub, ...(locale === undefined ? {} : { locale }) } : undefined,
  };
}
