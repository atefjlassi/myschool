// Seed data of the stub, mirroring backend/src/main/resources/db/seed/local/R__local_seed.sql and
// docker/keycloak/myschool-users-0.json (same ids, names, memberships).
import { createHash } from 'node:crypto';
import { seedSetup } from './setup-seed.mjs';
import { seedEnrollments } from './enrollments-seed.mjs';
import { seedPayments } from './payments-seed.mjs';
import { seedFees } from './student-fees-seed.mjs';
import { seedStudents } from './students-seed.mjs';

export const ORG_A = '0193b1c2-7a00-7000-8000-00000000000a';
export const ORG_B = '0193b1c2-7a00-7000-8000-00000000000b';
/** Stub-only TRIAL organization without members (invitation scenarios). */
export const ORG_C = '0193b1c2-7a00-7000-8000-00000000000c';
/** Stub-only ACTIVE organization with an owner and nothing set up (F-101 wizard specs). */
export const ORG_D = '0193b1c2-7a00-7000-8000-00000000000d';
/** F-101: Les Oliviers' establishment of the local seed, and a stub-only second one. */
export const EST_A1 = '0193b1c2-7a00-7000-8000-000000000501';
export const EST_A2 = '0193b1c2-7a00-7000-8000-000000000502';

/** Public, dev-only invitation token of the local seed (owner.b → El Amal). */
export const DEV_INVITATION_TOKEN = 'dev-only-invitation-token-el-amal-owner-b00';

/** Today in Tunis (UTC+1, no DST) as `YYYY-MM-DD`, shifted by `days`. */
export function tunisDate(days = 0) {
  return new Date(Date.now() + 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

function organization(id, slug, legalNameFr, legalNameAr, status, planExpiresOn) {
  const at = '2026-12-01T09:00:00Z';
  return {
    id,
    slug,
    legalNameFr,
    legalNameAr,
    taxId: null,
    phone: '+21671000000',
    email: null,
    addressFr: null,
    addressAr: null,
    status,
    planMaxStudents: 500,
    planExpiresOn,
    activeStudents: 0,
    statusChangedAt: at,
    createdAt: at,
    updatedAt: at,
    version: 0,
  };
}

function seedOrganizations() {
  return [
    // owner.a's plan expires in 10 days (AC-11 banner), like the local seed.
    organization(
      ORG_A,
      'les-oliviers',
      'École Les Oliviers',
      'مدرسة الزياتين',
      'ACTIVE',
      tunisDate(10),
    ),
    organization(ORG_B, 'el-amal', 'École El Amal', 'مدرسة الأمل', 'ACTIVE', tunisDate(365)),
    organization(ORG_C, 'ecole-ennour', 'École Ennour', 'مدرسة النور', 'TRIAL', tunisDate(200)),
    organization(ORG_D, 'ecole-ennakhil', 'École Ennakhil', null, 'ACTIVE', tunisDate(300)),
  ];
}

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
  // F-006 (ADR-0013): a staff account belongs to one organization; only family accounts span two.
  {
    id: '0193b1c2-7a00-7000-8000-000000000104',
    username: 'teacher.a@myschool.local',
    name: 'Karim Haddad',
    locale: 'ar',
    activeTenantId: ORG_A,
    platformAdmin: false,
    memberships: [{ tenantId: ORG_A, role: 'TEACHER', establishmentId: EST_A1 }],
  },
  {
    id: '0193b1c2-7a00-7000-8000-000000000105',
    username: 'teacher.b@myschool.local',
    name: 'Nour Ben Salah',
    locale: 'fr',
    activeTenantId: ORG_B,
    platformAdmin: false,
    memberships: [{ tenantId: ORG_B, role: 'TEACHER' }],
  },
  {
    id: '0193b1c2-7a00-7000-8000-000000000106',
    username: 'parent@myschool.local',
    name: 'Mounir Gharbi',
    locale: 'fr',
    activeTenantId: ORG_A,
    platformAdmin: false,
    memberships: [
      { tenantId: ORG_A, role: 'PARENT' },
      { tenantId: ORG_B, role: 'PARENT' },
    ],
  },
  // Stub only (F-101): owner of the empty organization D, and a DIRECTOR of Les Oliviers' E1.
  {
    id: '0193b1c2-7a00-7000-8000-0000000001d1',
    username: 'owner.d@stub.local',
    name: 'Hela Ben Ali',
    locale: 'fr',
    activeTenantId: ORG_D,
    platformAdmin: false,
    memberships: [{ tenantId: ORG_D, role: 'OWNER' }],
  },
  {
    id: '0193b1c2-7a00-7000-8000-0000000001d2',
    username: 'director.a@stub.local',
    name: 'Ridha Jaziri',
    locale: 'fr',
    activeTenantId: ORG_A,
    platformAdmin: false,
    memberships: [{ tenantId: ORG_A, role: 'DIRECTOR', establishmentId: EST_A1 }],
  },
  // Stub only (F-102): a SECRETARY and an ACCOUNTANT of Les Oliviers' E1 (scope specs).
  {
    id: '0193b1c2-7a00-7000-8000-0000000001d3',
    username: 'secretary.a@stub.local',
    name: 'Amel Chebbi',
    locale: 'fr',
    activeTenantId: ORG_A,
    platformAdmin: false,
    memberships: [{ tenantId: ORG_A, role: 'SECRETARY', establishmentId: EST_A1 }],
  },
  {
    id: '0193b1c2-7a00-7000-8000-0000000001d4',
    username: 'accountant.a@stub.local',
    name: 'Hatem Ayadi',
    locale: 'fr',
    activeTenantId: ORG_A,
    platformAdmin: false,
    memberships: [{ tenantId: ORG_A, role: 'ACCOUNTANT', establishmentId: EST_A1 }],
  },
  // Stub only (F-102 review #6): SECRETARY of E1 and ACCOUNTANT of E2 in the same organization.
  {
    id: '0193b1c2-7a00-7000-8000-0000000001d5',
    username: 'mixed.a@stub.local',
    name: 'Rim Belhaj',
    locale: 'fr',
    activeTenantId: ORG_A,
    platformAdmin: false,
    memberships: [
      { tenantId: ORG_A, role: 'SECRETARY', establishmentId: EST_A1 },
      { tenantId: ORG_A, role: 'ACCOUNTANT', establishmentId: EST_A2 },
    ],
  },
  // Stub only: an account without any membership yet (accepts invitations to any organization).
  {
    id: '0193b1c2-7a00-7000-8000-0000000001f1',
    username: 'newcomer@stub.local',
    name: 'Nouveau Compte',
    locale: 'fr',
    activeTenantId: null,
    platformAdmin: false,
    memberships: [],
  },
];

/** ADR-0013 staff roles; `PARENT` and `STUDENT` are family roles. */
const STAFF_ROLES = new Set(['OWNER', 'DIRECTOR', 'SECRETARY', 'ACCOUNTANT', 'TEACHER']);

/**
 * ADR-0013 (the backend's `account_binding_allows`): may `user` hold `role` in `tenantId`? Refused
 * when the account belongs to another organization and either the role or any of its roles is
 * staff.
 */
export function bindingAllows(user, tenantId, role) {
  if (!user.memberships.some((m) => m.tenantId !== tenantId)) return true;
  return !STAFF_ROLES.has(role) && !user.memberships.some((m) => STAFF_ROLES.has(m.role));
}

/** The stub "Keycloak" account of an email, if any (exact, case-insensitive). */
export function accountByEmail(email) {
  const wanted = email.toLowerCase();
  return [...state.users.values()].find((u) => u.username.toLowerCase() === wanted) ?? null;
}

export const sha256 = (value) => createHash('sha256').update(value).digest('hex');

/** Mutable per-run state; `reset()` restores the seed (POST /__stub/reset). */
export const state = {
  users: new Map(),
  accessTokenTtl: 300,
  codes: new Map(),
  /** refresh token → { userId, revoked } */
  refreshTokens: new Map(),
  /** Forced API failures: "METHOD path" → ProblemDetail */
  failures: new Map(),
  stats: { refreshGrants: 0, logouts: 0, lastLogout: null, feeReviews: 0 },
  /** F-004: id → OrganizationDetail (without allowedTransitions) */
  organizations: new Map(),
  /** F-004: id → invitation (with `tokenHash`, never the raw token) */
  invitations: new Map(),
  /** F-004: audit events, oldest first */
  audit: [],
  /** F-004: request ids received on platform calls (specs check the BFF sends them) */
  requestIds: [],
  /** F-101: tenant-owned academic structure (setup.mjs) */
  setup: null,
  /** F-102: families, guardians, students, numbering, history events (students.mjs) */
  students: null,
  /** F-103: enrollments by id (enrollments.mjs) */
  enrollments: null,
  /** F-104: fee plans by `establishment/year`, and the last activation request (fee-plans.mjs) */
  feePlans: new Map(),
  lastActivation: null,
  /** F-104: subscriptions, discounts, corrections, reviews (student-fees.mjs) */
  studentFees: null,
  /** F-105: payments, means, lines, refunds (payments.mjs) */
  payments: null,
  /** Bodies of the last change of class and of establishment. */
  lastPlacement: null,
  lastMove: null,
  lastArchive: null,
  /** F-109: saved imports (student-imports.mjs) */
  imports: [],
  /** F-110: `establishment/student` → balance, and every change (opening-balances.mjs) */
  openings: new Map(),
  openingChanges: [],
  /** F-107: history of the staff accesses, oldest first (staff.mjs) */
  staffEvents: [],
  /** F-111: open links between a teacher and a class (teaching.mjs) */
  teacherClasses: [],
};

export function reset() {
  state.users = new Map(USERS.map((u) => [u.id, structuredClone(u)]));
  state.accessTokenTtl = Number(process.env.STUB_ACCESS_TTL ?? 300);
  state.codes.clear();
  state.refreshTokens.clear();
  state.failures.clear();
  state.stats = { refreshGrants: 0, logouts: 0, lastLogout: null, feeReviews: 0 };
  state.organizations = new Map(seedOrganizations().map((o) => [o.id, o]));
  state.invitations = new Map();
  state.audit = [];
  state.requestIds = [];
  state.setup = seedSetup();
  state.unpricedStudents = 0;
  state.students = seedStudents();
  state.enrollments = seedEnrollments(state.setup);
  state.imports = [];
  state.openings = new Map();
  state.openingChanges = [];
  state.staffEvents = [];
  // F-111: teacher.a has two classes, like the local seed.
  state.teacherClasses = [...state.setup.classes.values()]
    .filter((c) => ['5B1', '7B1'].includes(c.name))
    .map((c) => ({
      userId: '0193b1c2-7a00-7000-8000-000000000104',
      establishmentId: EST_A1,
      classId: c.id,
      since: '2026-09-15',
    }));
  // F-201: nothing filled in; `/__stub/subjects` does it for a spec.
  state.subjects = [];
  state.levelSubjects = [];
  state.feePlans = new Map();
  state.lastActivation = null;
  state.studentFees = seedFees();
  state.payments = seedPayments();
  state.lastPlacement = null;
  state.lastMove = null;
  state.lastArchive = null;
  const now = new Date();
  // Dev seed invitation (owner.b has no account), as in R__local_seed.sql.
  state.invitations.set('0193b1c2-7a00-7000-8000-0000000000e1', {
    id: '0193b1c2-7a00-7000-8000-0000000000e1',
    organizationId: ORG_B,
    email: 'owner.b@myschool.local',
    role: 'OWNER',
    language: 'fr',
    status: 'PENDING',
    tokenHash: sha256(DEV_INVITATION_TOKEN),
    expiresAt: new Date(now.getTime() + 365 * 86_400_000).toISOString(),
    sentCount: 1,
    lastSentAt: now.toISOString(),
    acceptedAt: null,
    acceptedBy: null,
    revokedAt: null,
    accountEmailSentAt: null,
    createdAt: now.toISOString(),
  });
}

reset();
