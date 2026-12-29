// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeSession } from '../../../../../../test/auth-fixtures';

const guard = vi.hoisted(() => ({ requirePlatformAdmin: vi.fn() }));
vi.mock('@/features/platform/data', () => guard);
const nav = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw Object.assign(new Error('NEXT_REDIRECT'), { url });
  }),
}));
vi.mock('next/navigation', () => ({
  redirect: nav.redirect,
  unstable_rethrow: (e: unknown) => {
    if (e instanceof Error && e.message === 'NEXT_REDIRECT') throw e;
  },
}));
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => cache);
vi.mock('next-intl/server', () => ({ getLocale: async () => 'fr' }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));

const fetchMock = vi.fn<typeof fetch>();
const ORG = '0193b1c2-7a00-7000-8000-00000000000c';
const INV = '0193b1c2-7a00-7000-8000-0000000000f1';

function problem(status: number, code: string, errors?: unknown[]) {
  return Response.json(
    { type: 'about:blank', title: 'x', status, code, ...(errors ? { errors } : {}) },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

const VALID = {
  legalNameFr: 'École Ennour',
  legalNameAr: '',
  taxId: '',
  phone: '71 000 000',
  email: '',
  addressFr: '',
  addressAr: '',
  planMaxStudents: '300',
  planExpiresOn: '2027-09-30',
};

const ISSUED = {
  invitation: {
    id: INV,
    organizationId: ORG,
    email: 'o@x.tn',
    role: 'OWNER',
    language: 'fr',
    status: 'PENDING',
    expiresAt: '2026-12-22T10:00:00Z',
    sentCount: 1,
    lastSentAt: '2026-12-15T10:00:00Z',
    createdAt: '2026-12-15T10:00:00Z',
  },
  invitationUrl: 'http://localhost:3000/fr/invitations/abc',
  emailDelivery: 'SENT',
};

describe('platform console actions (F-004 §10.1)', () => {
  beforeEach(async () => {
    vi.stubEnv('BACKEND_URL', 'http://backend.test');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    nav.redirect.mockClear();
    cache.revalidatePath.mockClear();
    guard.requirePlatformAdmin.mockResolvedValue(await makeSession({ accessToken: 'admin-tok' }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('every action checks the platform-admin guard first', async () => {
    guard.requirePlatformAdmin.mockRejectedValue(
      Object.assign(new Error('NEXT_REDIRECT'), { url: '/fr/forbidden' }),
    );
    const a = await import('./actions');
    await expect(a.createOrganization({}, form(VALID))).rejects.toThrow('NEXT_REDIRECT');
    await expect(
      a.changeOrganizationStatus({ organizationId: ORG, status: 'ACTIVE', version: 0 }),
    ).rejects.toThrow('NEXT_REDIRECT');
    await expect(a.revokeInvitation({ organizationId: ORG, invitationId: INV })).rejects.toThrow(
      'NEXT_REDIRECT',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('create: zod errors never reach the API', async () => {
    const { createOrganization } = await import('./actions');
    const state = await createOrganization({}, form({ ...VALID, phone: 'x', legalNameFr: '' }));
    expect(state.fieldErrors).toEqual({
      legalNameFr: 'validation.required',
      phone: 'validation.format',
    });
    expect(state.values?.phone).toBe('x');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('create: POSTs the normalized body with bearer + X-Request-Id, then opens the detail page', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ id: ORG }, { status: 201 }));
    const { createOrganization } = await import('./actions');
    await expect(createOrganization({}, form(VALID))).rejects.toThrow('NEXT_REDIRECT');
    const request = fetchMock.mock.calls[0][0] as Request;
    expect(request.method).toBe('POST');
    expect(request.url).toBe('http://backend.test/api/v1/platform/organizations');
    expect(request.headers.get('authorization')).toBe('Bearer admin-tok');
    expect(request.headers.get('x-request-id')).toMatch(/^[A-Za-z0-9-]{8,64}$/);
    expect(await request.json()).toMatchObject({ phone: '+21671000000', planMaxStudents: 300 });
    expect(nav.redirect).toHaveBeenCalledWith(`/fr/platform/organizations/${ORG}`);
  });

  it('create: backend field errors and codes are mapped', async () => {
    fetchMock.mockResolvedValueOnce(
      problem(400, 'request.invalid', [{ field: 'phone', code: 'validation.format' }]),
    );
    const { createOrganization } = await import('./actions');
    await expect(createOrganization({}, form(VALID))).resolves.toMatchObject({
      code: 'request.invalid',
      fieldErrors: { phone: 'validation.format' },
    });
  });

  it('update: merge PATCH with only changed fields + version', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ id: ORG }));
    const { updateOrganization } = await import('./actions');
    const fd = form({
      ...VALID,
      planMaxStudents: '400',
      version: '4',
      initial: JSON.stringify(VALID),
    });
    await expect(updateOrganization(ORG, {}, fd)).rejects.toThrow('NEXT_REDIRECT');
    const request = fetchMock.mock.calls[0][0] as Request;
    expect(request.method).toBe('PATCH');
    expect(await request.json()).toEqual({ version: 4, planMaxStudents: 400 });
  });

  it('update: nothing changed → no call; stale version → resource.conflict', async () => {
    const { updateOrganization } = await import('./actions');
    const same = form({ ...VALID, version: '1', initial: JSON.stringify(VALID) });
    await expect(updateOrganization(ORG, {}, same)).rejects.toThrow('NEXT_REDIRECT');
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(problem(409, 'resource.conflict'));
    const changed = form({
      ...VALID,
      legalNameFr: 'B',
      version: '1',
      initial: JSON.stringify(VALID),
    });
    await expect(updateOrganization(ORG, {}, changed)).resolves.toMatchObject({
      code: 'resource.conflict',
    });
  });

  it('status change: body {status, version}; 409 code returned, page revalidated', async () => {
    fetchMock.mockResolvedValueOnce(problem(409, 'organization.invalidTransition'));
    const { changeOrganizationStatus } = await import('./actions');
    await expect(
      changeOrganizationStatus({ organizationId: ORG, status: 'ARCHIVED', version: 2 }),
    ).resolves.toEqual({ ok: false, code: 'organization.invalidTransition' });
    const request = fetchMock.mock.calls[0][0] as Request;
    expect(request.url).toBe(`http://backend.test/api/v1/platform/organizations/${ORG}/status`);
    expect(await request.json()).toEqual({ status: 'ARCHIVED', version: 2 });
    expect(cache.revalidatePath).toHaveBeenCalledWith(`/fr/platform/organizations/${ORG}`);
    await expect(
      changeOrganizationStatus({ organizationId: 'x', status: 'NOPE', version: 2 }),
    ).resolves.toEqual({ ok: false, code: 'request.invalid' });
  });

  it('invite: role OWNER, returns the one-time link; alreadyPending mapped', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(ISSUED, { status: 201 }));
    const { inviteOwner } = await import('./actions');
    const state = await inviteOwner(ORG, {}, form({ email: 'O@X.tn', language: 'ar' }));
    expect(state.issued).toEqual({
      invitationUrl: ISSUED.invitationUrl,
      emailDelivery: 'SENT',
      email: 'o@x.tn',
    });
    expect(await (fetchMock.mock.calls[0][0] as Request).json()).toEqual({
      email: 'o@x.tn',
      language: 'ar',
      role: 'OWNER',
    });

    fetchMock.mockResolvedValueOnce(problem(409, 'invitation.alreadyPending'));
    await expect(
      inviteOwner(ORG, {}, form({ email: 'o@x.tn', language: 'fr' })),
    ).resolves.toMatchObject({ code: 'invitation.alreadyPending' });
  });

  it('resend returns the new link; revoke 409 notPending', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ ...ISSUED, emailDelivery: 'FAILED' }));
    fetchMock.mockResolvedValueOnce(problem(409, 'invitation.notPending'));
    const { resendInvitation, revokeInvitation } = await import('./actions');
    await expect(
      resendInvitation({ organizationId: ORG, invitationId: INV }),
    ).resolves.toMatchObject({
      ok: true,
      issued: { emailDelivery: 'FAILED' },
    });
    expect((fetchMock.mock.calls[0][0] as Request).url).toBe(
      `http://backend.test/api/v1/platform/organizations/${ORG}/invitations/${INV}/resend`,
    );
    await expect(revokeInvitation({ organizationId: ORG, invitationId: INV })).resolves.toEqual({
      ok: false,
      code: 'invitation.notPending',
    });
  });

  it('F-006 AC-8: invite 409 accountInOtherOrganization → email field error; 503 → code', async () => {
    fetchMock.mockResolvedValueOnce(problem(409, 'invitation.accountInOtherOrganization'));
    fetchMock.mockResolvedValueOnce(problem(503, 'identity.providerUnavailable'));
    const { inviteOwner } = await import('./actions');
    const values = { email: 'teacher.a@myschool.local', language: 'fr' };
    await expect(inviteOwner(ORG, {}, form(values))).resolves.toEqual({
      values,
      fieldErrors: { email: 'invitation.accountInOtherOrganization' },
    });
    await expect(inviteOwner(ORG, {}, form(values))).resolves.toEqual({
      values,
      code: 'identity.providerUnavailable',
    });
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });

  it('F-004 AC-22: invite 409 alreadyMember → email field error', async () => {
    fetchMock.mockResolvedValueOnce(problem(409, 'invitation.alreadyMember'));
    const { inviteOwner } = await import('./actions');
    const values = { email: 'owner.a@myschool.local', language: 'fr' };
    await expect(inviteOwner(ORG, {}, form(values))).resolves.toEqual({
      values,
      fieldErrors: { email: 'invitation.alreadyMember' },
    });
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });

  it('F-006 AC-8: resend 409 accountInOtherOrganization and 503 are returned as codes', async () => {
    fetchMock.mockResolvedValueOnce(problem(409, 'invitation.accountInOtherOrganization'));
    fetchMock.mockResolvedValueOnce(problem(503, 'identity.providerUnavailable'));
    const { resendInvitation } = await import('./actions');
    await expect(resendInvitation({ organizationId: ORG, invitationId: INV })).resolves.toEqual({
      ok: false,
      code: 'invitation.accountInOtherOrganization',
    });
    await expect(resendInvitation({ organizationId: ORG, invitationId: INV })).resolves.toEqual({
      ok: false,
      code: 'identity.providerUnavailable',
    });
  });

  it('network failure → server.error', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    const { revokeInvitation } = await import('./actions');
    await expect(revokeInvitation({ organizationId: ORG, invitationId: INV })).resolves.toEqual({
      ok: false,
      code: 'server.error',
    });
  });
});
