import 'server-only';
import { decodeJwt } from 'jose';

/**
 * Reads claims of an access token we just received from Keycloak over TLS (or localhost).
 * No signature check: the BFF never trusts these claims for authorization (Spring validates the
 * token on every call); they only drive session bookkeeping (expiry, active tenant).
 */
export function accessTokenClaims(accessToken: string): {
  exp: number | null;
  tenantId: string | null;
} {
  try {
    const claims = decodeJwt(accessToken);
    const tenant = claims['tenant_id'];
    return {
      exp: typeof claims.exp === 'number' ? claims.exp : null,
      tenantId: typeof tenant === 'string' && tenant !== '' ? tenant : null,
    };
  } catch {
    return { exp: null, tenantId: null };
  }
}
