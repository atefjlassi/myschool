// Seed data of the stub, mirroring backend/src/main/resources/db/seed/local/R__local_seed.sql and
// docker/keycloak/myschool-users-0.json (same ids, names, memberships).

export const ORG_A = '0193b1c2-7a00-7000-8000-00000000000a';
export const ORG_B = '0193b1c2-7a00-7000-8000-00000000000b';

export const ORGANIZATIONS = {
  [ORG_A]: {
    id: ORG_A,
    legalNameFr: 'École Les Oliviers',
    legalNameAr: 'مدرسة الزياتين',
    status: 'ACTIVE',
  },
  [ORG_B]: {
    id: ORG_B,
    legalNameFr: 'École El Amal',
    legalNameAr: 'مدرسة الأمل',
    status: 'ACTIVE',
  },
};

/** Keycloak-side users (id = token `sub`) with the initial `active_tenant_id` attribute. */
export const USERS = [
  {
    id: '0193b1c2-7a00-7000-8000-000000000101',
    username: 'admin@myschool.local',
    name: 'Admin Plateforme',
    locale: 'fr',
    activeTenantId: null,
    platformAdmin: true,
    memberships: [],
  },
  {
    id: '0193b1c2-7a00-7000-8000-000000000102',
    username: 'owner.a@myschool.local',
    name: 'Sami Trabelsi',
    locale: 'fr',
    activeTenantId: ORG_A,
    platformAdmin: false,
    memberships: [{ tenantId: ORG_A, role: 'OWNER' }],
  },
  {
    id: '0193b1c2-7a00-7000-8000-000000000103',
    username: 'secretary.b@myschool.local',
    name: 'Leila Mansour',
    locale: 'ar',
    activeTenantId: ORG_B,
    platformAdmin: false,
    memberships: [{ tenantId: ORG_B, role: 'SECRETARY' }],
  },
  {
    id: '0193b1c2-7a00-7000-8000-000000000104',
    username: 'teacher@myschool.local',
    name: 'Karim Haddad',
    locale: 'fr',
    activeTenantId: ORG_A,
    platformAdmin: false,
    memberships: [
      { tenantId: ORG_A, role: 'TEACHER' },
      { tenantId: ORG_B, role: 'TEACHER' },
    ],
  },
];

/** Mutable per-run state; `reset()` restores the seed (POST /__stub/reset). */
export const state = {
  users: new Map(),
  accessTokenTtl: 300,
  codes: new Map(),
  /** refresh token → { userId, revoked } */
  refreshTokens: new Map(),
  /** Forced API failures: "METHOD path" → ProblemDetail */
  failures: new Map(),
  stats: { refreshGrants: 0, logouts: 0, lastLogout: null },
};

export function reset() {
  state.users = new Map(USERS.map((u) => [u.id, structuredClone(u)]));
  state.accessTokenTtl = Number(process.env.STUB_ACCESS_TTL ?? 300);
  state.codes.clear();
  state.refreshTokens.clear();
  state.failures.clear();
  state.stats = { refreshGrants: 0, logouts: 0, lastLogout: null };
}

reset();
