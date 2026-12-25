// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeSession } from '../../../test/auth-fixtures';
import { meFixture } from '../../../test/me-fixtures';

const auth = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock('@/lib/auth/get-session', () => ({
  requireSession: auth.requireSession,
  currentPath: async () => null,
  loginPath: () => '/auth/login',
}));
const me = vi.hoisted(() => ({ getMe: vi.fn() }));
vi.mock('@/features/me/data', () => ({ getMe: me.getMe }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw Object.assign(new Error('NEXT_REDIRECT'), { url });
  }),
  unstable_rethrow: (e: unknown) => {
    if (e instanceof Error && e.message === 'NEXT_REDIRECT') throw e;
  },
}));
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock('next/cache', () => cache);
vi.mock('next-intl/server', () => ({ getLocale: async () => 'fr' }));

const fetchMock = vi.fn<typeof fetch>();
const TENANT = '0193b1c2-7a00-7000-8000-00000000000a';
const E1 = '0193b1c2-7a00-7000-8000-000000000501';
const STUDENT = '0193b1c2-7a00-7000-8000-000000000c01';
const FAMILY = '0193b1c2-7a00-7000-8000-000000000a01';
const GUARDIAN = '0193b1c2-7a00-7000-8000-000000000b02';

function problem(status: number, code: string, extra: Record<string, unknown> = {}) {
  return Response.json(
    { type: 'about:blank', title: 'x', status, code, ...extra },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

const request = (i: number) => fetchMock.mock.calls[i][0] as Request;

const registration = {
  guardians: [
    {
      phone: '98 123 456',
      secondPhone: '',
      relationship: 'FATHER' as const,
      lastNameFr: 'Ben Salah',
      firstNameFr: 'Mohamed',
      lastNameAr: '',
      firstNameAr: '',
      email: '',
    },
  ],
  primaryIndex: 0,
  addressText: '',
  student: {
    lastNameFr: 'Ben Salah',
    firstNameFr: 'Yassine',
    lastNameAr: '',
    firstNameAr: '',
    birthDate: '2016-03-14',
    gender: 'MALE' as const,
    notes: '',
    establishmentId: E1,
    matriculeMode: 'manual' as const,
    matricule: 'X-1',
    levelId: '',
    classId: '',
  },
};

describe('students Server Actions (spec Design §10.1)', () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.stubEnv('BACKEND_URL', 'http://backend.test');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    cache.revalidatePath.mockClear();
    auth.requireSession.mockResolvedValue(await makeSession({ activeTenantId: TENANT }));
    me.getMe.mockResolvedValue(meFixture({ roles: ['SECRETARY'] }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('refuses a form rendered for another organization, nothing sent', async () => {
    const { registerFamily } = await import('./actions');
    await expect(
      registerFamily({ tenantId: '0193b1c2-7a00-7000-8000-00000000000b', values: registration }),
    ).resolves.toEqual({ ok: false, code: 'tenant.changed' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('registers: E.164 phone, no matricule for a SECRETARY, lands on the student (AC-1)', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ studentId: STUDENT, familyId: FAMILY, matricule: '00013' }, { status: 201 }),
    );
    const { registerFamily } = await import('./actions');
    const result = await registerFamily({ tenantId: TENANT, values: registration });
    expect(result).toEqual({ ok: true, next: `/students/${STUDENT}?done=registered` });
    const sent = request(0);
    expect(sent.method).toBe('POST');
    expect(new URL(sent.url).pathname).toBe('/api/v1/families');
    const body = await sent.json();
    expect(body.guardians[0]).toMatchObject({ phone: '+21698123456', primary: true });
    expect(body.student).not.toHaveProperty('matricule');
    expect(body.confirmDuplicate).toBe(false);
    expect(cache.revalidatePath).toHaveBeenCalled();
  });

  it('OWNER/DIRECTOR send the typed matricule and confirmDuplicate on resend', async () => {
    me.getMe.mockResolvedValue(meFixture({ roles: ['DIRECTOR'] }));
    fetchMock.mockResolvedValueOnce(
      Response.json({ studentId: STUDENT, familyId: FAMILY, matricule: 'X-1' }, { status: 201 }),
    );
    const { registerFamily } = await import('./actions');
    await registerFamily({ tenantId: TENANT, values: registration, confirmDuplicate: true });
    const body = await request(0).json();
    expect(body.student.matricule).toBe('X-1');
    expect(body.confirmDuplicate).toBe(true);
  });

  it('client-side field errors by API path, nothing sent', async () => {
    const { registerFamily } = await import('./actions');
    const result = await registerFamily({
      tenantId: TENANT,
      values: { ...registration, guardians: [{ ...registration.guardians[0], phone: '' }] },
    });
    expect(result).toEqual({
      ok: false,
      fieldErrors: { 'guardians[0].phone': 'guardian.phoneRequiredForPrimary' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps 409 guardian.phoneInUse to the indexed field and keeps the code (AC-9)', async () => {
    fetchMock.mockResolvedValueOnce(
      problem(409, 'guardian.phoneInUse', {
        errors: [{ field: 'guardians[0].phone', code: 'guardian.phoneInUse' }],
      }),
    );
    const { registerFamily } = await import('./actions');
    const result = await registerFamily({ tenantId: TENANT, values: registration });
    expect(result).toEqual({
      ok: false,
      code: 'guardian.phoneInUse',
      fieldErrors: { 'guardians[0].phone': 'guardian.phoneInUse' },
    });
  });

  it('returns the duplicates of 409 student.possibleDuplicate (AC-10)', async () => {
    const duplicates = [
      {
        inScope: false,
        lastNameFr: 'Kefi',
        firstNameFr: 'Omar',
        establishment: { id: E1, nameFr: 'E2' },
      },
    ];
    fetchMock.mockResolvedValueOnce(problem(409, 'student.possibleDuplicate', { duplicates }));
    const { addStudentToFamily } = await import('./actions');
    const result = await addStudentToFamily({
      tenantId: TENANT,
      familyId: FAMILY,
      student: registration.student,
    });
    expect(result).toEqual({ ok: false, code: 'student.possibleDuplicate', duplicates });
    expect(new URL(request(0).url).pathname).toBe(`/api/v1/families/${FAMILY}/students`);
  });

  it('update: merge PATCH of the changed fields only, with the version (AC-21)', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ id: STUDENT }));
    const { updateStudent } = await import('./actions');
    const initial = {
      lastNameFr: 'Ben Salah',
      firstNameFr: 'Yassine',
      lastNameAr: '',
      firstNameAr: '',
      birthDate: '',
      gender: '',
      notes: '',
      matricule: '00001',
    };
    const result = await updateStudent({
      tenantId: TENANT,
      studentId: STUDENT,
      version: 3,
      canEditMatricule: false,
      initial,
      values: { ...initial, lastNameAr: 'بن صالح', firstNameAr: 'ياسين' },
    });
    expect(result).toEqual({ ok: true, next: `/students/${STUDENT}?done=saved` });
    const sent = request(0);
    expect(sent.method).toBe('PATCH');
    expect(await sent.json()).toEqual({ version: 3, lastNameAr: 'بن صالح', firstNameAr: 'ياسين' });
  });

  it('a stale version gives resource.conflict', async () => {
    fetchMock.mockResolvedValueOnce(problem(409, 'resource.conflict'));
    const { archiveStudent } = await import('./actions');
    await expect(
      archiveStudent({
        tenantId: TENANT,
        studentId: STUDENT,
        version: 1,
        archivedOn: '2026-11-15',
        reason: 'LEFT',
      }),
    ).resolves.toEqual({ ok: false, code: 'resource.conflict' });
  });

  it('the choice on the months already paid goes with the archive and the move (F-105 AC-30)', async () => {
    fetchMock.mockImplementation(async () => Response.json({ id: STUDENT }));
    const { archiveStudent, changeStudentEstablishment } = await import('./actions');
    const ref = { tenantId: TENANT, studentId: STUDENT, version: 1 };
    const leave = { ...ref, archivedOn: '2026-11-15', reason: 'LEFT' };
    await archiveStudent({ ...leave, paidInstallmentsChoice: 'RELEASE' });
    expect(await request(0).json()).toMatchObject({ paidInstallmentsChoice: 'RELEASE' });
    await archiveStudent(leave);
    expect(await request(1).json()).not.toHaveProperty('paidInstallmentsChoice');
    await changeStudentEstablishment({
      ...ref,
      establishmentId: E1,
      paidInstallmentsChoice: 'KEEP',
    });
    expect(await request(2).json()).toMatchObject({ paidInstallmentsChoice: 'KEEP' });
    expect(cache.revalidatePath).toHaveBeenCalledWith('/[locale]/fee-reviews', 'layout');
    await expect(
      archiveStudent({ ...leave, paidInstallmentsChoice: 'ALL' as never }),
    ).resolves.toEqual({ ok: false, code: 'request.invalid' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('delete: 409 student.inUse is returned (the dialog offers Archiver), success → list', async () => {
    fetchMock.mockResolvedValueOnce(problem(409, 'student.inUse'));
    fetchMock.mockResolvedValueOnce(Response.json({ familyDeleted: false }));
    const { deleteStudent } = await import('./actions');
    const ref = { tenantId: TENANT, studentId: STUDENT, version: 0 };
    await expect(deleteStudent(ref)).resolves.toEqual({ ok: false, code: 'student.inUse' });
    await expect(deleteStudent(ref)).resolves.toEqual({ ok: true, next: '/students?done=deleted' });
    expect(new URL(request(1).url).searchParams.get('version')).toBe('0');
  });

  it('a 403 auth.forbidden comes back as an alert, not the forbidden page', async () => {
    fetchMock.mockResolvedValueOnce(problem(403, 'auth.forbidden'));
    const { restoreStudent } = await import('./actions');
    await expect(
      restoreStudent({ tenantId: TENANT, studentId: STUDENT, version: 0 }),
    ).resolves.toEqual({ ok: false, code: 'auth.forbidden' });
  });

  it('guardians: add, set primary, remove with the right paths and bodies (AC-13…AC-15)', async () => {
    fetchMock
      .mockResolvedValueOnce(problem(409, 'family.guardianLimit'))
      .mockResolvedValueOnce(Response.json({ id: FAMILY }))
      .mockResolvedValueOnce(problem(409, 'guardian.cannotRemovePrimary'));
    const actions = await import('./actions');
    await expect(
      actions.addGuardian({
        tenantId: TENANT,
        familyId: FAMILY,
        values: { ...registration.guardians[0], phone: '' },
      }),
    ).resolves.toEqual({ ok: false, code: 'family.guardianLimit' });
    await expect(
      actions.setPrimaryGuardian({
        tenantId: TENANT,
        familyId: FAMILY,
        guardianId: GUARDIAN,
        version: 2,
      }),
    ).resolves.toEqual({ ok: true, next: `/families/${FAMILY}?done=saved` });
    expect(await request(1).json()).toEqual({ version: 2, guardianId: GUARDIAN });
    await expect(
      actions.removeGuardian({
        tenantId: TENANT,
        familyId: FAMILY,
        guardianId: GUARDIAN,
        version: 0,
      }),
    ).resolves.toEqual({ ok: false, code: 'guardian.cannotRemovePrimary' });
    expect(new URL(request(2).url).pathname).toBe(
      `/api/v1/families/${FAMILY}/guardians/${GUARDIAN}`,
    );
  });

  it('numbering: prefix upper-cased, invalid prefix stays local (AC-27)', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ prefix: 'OL-', width: 6 }));
    const { updateStudentNumbering } = await import('./actions');
    await expect(
      updateStudentNumbering({ tenantId: TENANT, version: 0, prefix: 'ol-', width: 6 }),
    ).resolves.toEqual({ ok: true });
    expect(await request(0).json()).toEqual({ version: 0, prefix: 'OL-', width: 6 });
    await expect(
      updateStudentNumbering({ tenantId: TENANT, version: 0, prefix: 'TOOLONG7', width: 6 }),
    ).resolves.toEqual({ ok: false, fieldErrors: { prefix: 'studentNumbering.prefixFormat' } });
  });

  it('network failure → server.error, no personal data logged', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed for Ben Salah'));
    const { registerFamily } = await import('./actions');
    await expect(registerFamily({ tenantId: TENANT, values: registration })).resolves.toEqual({
      ok: false,
      code: 'server.error',
    });
    expect(JSON.stringify(error.mock.calls)).not.toContain('Ben Salah');
    error.mockRestore();
  });
});
