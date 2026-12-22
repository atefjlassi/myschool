// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeSession } from '../../../test/auth-fixtures';

const auth = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock('@/lib/auth/get-session', () => ({
  requireSession: auth.requireSession,
  currentPath: async () => null,
  loginPath: () => '/auth/login',
}));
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
const YEAR = '0193b1c2-7a00-7000-8000-000000000601';
const LEVEL = '0193b1c2-7a00-7000-8000-000000000704';

function problem(status: number, code: string, errors?: unknown[]) {
  return Response.json(
    { type: 'about:blank', title: 'x', status, code, ...(errors ? { errors } : {}) },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

function progress(nextStep: unknown, completed = false) {
  return Response.json({ completed, nextStep, organizationSteps: [], establishments: [] });
}

const call = (i: number) => fetchMock.mock.calls[i][0] as Request;

const PROFILE = {
  legalNameAr: '',
  taxId: '',
  phone: '+21671000000',
  email: '',
  addressFr: '',
  addressAr: '',
};

describe('setup Server Actions (design §8.5)', () => {
  beforeEach(async () => {
    vi.stubEnv('BACKEND_URL', 'http://backend.test');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    cache.revalidatePath.mockClear();
    auth.requireSession.mockResolvedValue(await makeSession({ activeTenantId: TENANT }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('refuses a form rendered for another organization (F-002 §6), nothing sent', async () => {
    const { completeStep } = await import('./actions');
    await expect(
      completeStep({ tenantId: '0193b1c2-7a00-7000-8000-00000000000b', step: 'ESTABLISHMENTS' }),
    ).resolves.toEqual({ ok: false, code: 'tenant.changed' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('organization: merge PATCH with the changed fields only, then completes the step', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ id: TENANT }))
      .mockResolvedValueOnce(progress({ step: 'ESTABLISHMENTS', establishmentId: null }));
    const { saveOrganizationProfile } = await import('./actions');
    const result = await saveOrganizationProfile({
      tenantId: TENANT,
      mode: 'wizard',
      version: 4,
      initial: PROFILE,
      values: { ...PROFILE, legalNameAr: 'مدرسة', phone: '71 000 000' },
    });
    expect(result).toEqual({ ok: true, next: '/setup/establishments' });
    expect(call(0).method).toBe('PATCH');
    expect(call(0).url).toBe('http://backend.test/api/v1/organization');
    expect(await call(0).json()).toEqual({ version: 4, legalNameAr: 'مدرسة' });
    expect(await call(1).json()).toEqual({ step: 'ORGANIZATION' });
    expect(cache.revalidatePath).toHaveBeenCalledWith('/[locale]', 'layout');
  });

  it('organization in Settings: no step completion; nothing changed → no PATCH', async () => {
    const { saveOrganizationProfile } = await import('./actions');
    await expect(
      saveOrganizationProfile({
        tenantId: TENANT,
        mode: 'settings',
        version: 4,
        initial: PROFILE,
        values: PROFILE,
      }),
    ).resolves.toEqual({ ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('academic year: zod errors use the API paths and never reach the API', async () => {
    const { saveAcademicYear } = await import('./actions');
    const result = await saveAcademicYear({
      tenantId: TENANT,
      mode: 'wizard',
      establishmentId: E1,
      existing: null,
      values: {
        label: '2026-2028',
        startDate: '2026-09-15',
        endDate: '2027-06-30',
        terms: [
          { startDate: '2026-09-15', endDate: '2026-12-19' },
          { startDate: '2026-12-19', endDate: '2027-03-13' },
          { startDate: '2027-03-29', endDate: '2027-06-30' },
        ],
      },
    });
    expect(result).toEqual({
      ok: false,
      fieldErrors: { label: 'academicYear.labelFormat', 'terms[1].startDate': 'term.overlap' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('academic year: PUT with version; backend field errors and conflicts are mapped', async () => {
    fetchMock.mockResolvedValueOnce(
      problem(400, 'request.invalid', [{ field: 'terms[2].endDate', code: 'term.outsideYear' }]),
    );
    const { saveAcademicYear } = await import('./actions');
    const values = {
      label: '2026-2027',
      startDate: '2026-09-15',
      endDate: '2027-06-30',
      terms: [
        { startDate: '2026-09-15', endDate: '2026-12-19' },
        { startDate: '2027-01-04', endDate: '2027-03-13' },
        { startDate: '2027-03-29', endDate: '2027-06-30' },
      ],
    };
    await expect(
      saveAcademicYear({
        tenantId: TENANT,
        mode: 'wizard',
        establishmentId: E1,
        existing: { id: YEAR, version: 2 },
        values,
      }),
    ).resolves.toEqual({ ok: false, fieldErrors: { 'terms[2].endDate': 'term.outsideYear' } });
    expect(call(0).method).toBe('PUT');
    expect(call(0).url).toBe(
      `http://backend.test/api/v1/establishments/${E1}/academic-years/${YEAR}`,
    );
    expect(await call(0).json()).toMatchObject({ version: 2, terms: [{ ordinal: 1 }, {}, {}] });

    fetchMock.mockResolvedValueOnce(problem(409, 'academicYear.overlap'));
    await expect(
      saveAcademicYear({
        tenantId: TENANT,
        mode: 'wizard',
        establishmentId: E1,
        existing: null,
        values,
      }),
    ).resolves.toEqual({ ok: false, code: 'academicYear.overlap' });
  });

  it('classes: indexed duplicate errors from the 409 are kept for the rows (AC-7)', async () => {
    fetchMock.mockResolvedValueOnce(
      problem(409, 'class.duplicateName', [
        { field: 'classes[1].name', code: 'class.duplicateName' },
      ]),
    );
    const { createClasses } = await import('./actions');
    const result = await createClasses({
      tenantId: TENANT,
      mode: 'wizard',
      establishmentId: E1,
      academicYearId: YEAR,
      rows: [
        { offeredLevelId: LEVEL, name: '1B3', capacity: '30' },
        { offeredLevelId: LEVEL, name: '1B1', capacity: '' },
      ],
    });
    expect(result).toEqual({
      ok: false,
      code: 'class.duplicateName',
      fieldErrors: { 'classes[1].name': 'class.duplicateName' },
    });
    expect(await call(0).json()).toEqual({
      classes: [
        { offeredLevelId: LEVEL, name: '1B3', capacity: 30 },
        { offeredLevelId: LEVEL, name: '1B1', capacity: null },
      ],
    });
  });

  it('classes: no new rows in the wizard just completes the step', async () => {
    fetchMock.mockResolvedValueOnce(progress({ step: 'SERVICES', establishmentId: E1 }));
    const { createClasses } = await import('./actions');
    await expect(
      createClasses({
        tenantId: TENANT,
        mode: 'wizard',
        establishmentId: E1,
        academicYearId: YEAR,
        rows: [],
      }),
    ).resolves.toEqual({ ok: true, next: `/setup/${E1}/services` });
    expect(await call(0).json()).toEqual({ step: 'CLASSES', establishmentId: E1 });
  });

  it('offered levels: in-use ids come out of the 409 (AC-8)', async () => {
    fetchMock.mockResolvedValueOnce(
      problem(409, 'offeredLevel.inUse', [
        { field: `offeredLevels[${LEVEL}]`, code: 'offeredLevel.inUse' },
      ]),
    );
    const { saveOfferedLevels } = await import('./actions');
    await expect(
      saveOfferedLevels({
        tenantId: TENANT,
        mode: 'wizard',
        establishmentId: E1,
        academicYearId: YEAR,
        selection: { levels: [] },
        selectionChanged: true,
        deactivate: [],
        activate: [],
        codes: [],
      }),
    ).resolves.toEqual({ ok: false, code: 'offeredLevel.inUse', inUse: [LEVEL] });
  });

  const levelInput = {
    tenantId: TENANT,
    mode: 'wizard' as const,
    establishmentId: E1,
    academicYearId: YEAR,
    deactivate: [] as Array<{ id: string; version: number }>,
    activate: [] as string[],
    codes: [] as Array<{
      catalogLevelId: string;
      catalogSectionId: string | null;
      shortCode: string;
    }>,
  };
  const PRIMARY_1 = '0f101000-0000-7000-8001-000000000004';

  it('offered levels: one PUT, then the step; nothing changed skips the PUT', async () => {
    const pair = {
      id: LEVEL,
      catalogLevelId: PRIMARY_1,
      catalogSectionId: null,
      shortCode: '1B',
      active: false,
      version: 5,
    };
    fetchMock
      .mockResolvedValueOnce(Response.json({ content: [pair] }))
      .mockResolvedValueOnce(progress({ step: 'CLASSES', establishmentId: E1 }));
    const { saveOfferedLevels } = await import('./actions');
    const selection = { levels: [{ catalogLevelId: PRIMARY_1, catalogSectionIds: [] }] };
    await expect(
      saveOfferedLevels({ ...levelInput, selection, selectionChanged: true }),
    ).resolves.toEqual({ ok: true, next: `/setup/${E1}/classes` });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(call(0).method).toBe('PUT');
    expect(await call(0).json()).toEqual(selection);
    expect(call(1).url).toBe('http://backend.test/api/v1/setup-progress/completed-steps');

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(progress({ step: 'CLASSES', establishmentId: E1 }));
    await saveOfferedLevels({ ...levelInput, selection, selectionChanged: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(call(0).url).toBe('http://backend.test/api/v1/setup-progress/completed-steps');
  });

  it('offered levels (AC-8a): deactivate first, then the PUT, then reactivate and rename', async () => {
    const OTHER = '0193b1c2-7a00-7000-8000-0000000007ff';
    fetchMock
      .mockResolvedValueOnce(Response.json({ id: OTHER }))
      .mockResolvedValueOnce(
        Response.json({
          content: [
            {
              id: LEVEL,
              catalogLevelId: PRIMARY_1,
              catalogSectionId: null,
              shortCode: '1B',
              active: false,
              version: 5,
            },
          ],
        }),
      )
      .mockResolvedValueOnce(Response.json({ id: LEVEL }));
    const { saveOfferedLevels } = await import('./actions');
    await expect(
      saveOfferedLevels({
        ...levelInput,
        mode: 'settings',
        selection: { levels: [{ catalogLevelId: PRIMARY_1, catalogSectionIds: [] }] },
        selectionChanged: false,
        deactivate: [{ id: OTHER, version: 2 }],
        activate: [LEVEL],
        codes: [{ catalogLevelId: PRIMARY_1, catalogSectionId: null, shortCode: ' CP ' }],
      }),
    ).resolves.toEqual({ ok: true });
    expect([call(0).method, call(1).method, call(2).method]).toEqual(['PATCH', 'PUT', 'PATCH']);
    expect(await call(0).json()).toEqual({ version: 2, active: false });
    // the version comes from the PUT's answer
    expect(await call(2).json()).toEqual({ version: 5, active: true, shortCode: 'CP' });
  });

  it('offered levels: an empty short code is refused on its field, nothing sent', async () => {
    const { saveOfferedLevels } = await import('./actions');
    await expect(
      saveOfferedLevels({
        ...levelInput,
        selection: { levels: [{ catalogLevelId: PRIMARY_1, catalogSectionIds: [] }] },
        selectionChanged: true,
        codes: [{ catalogLevelId: PRIMARY_1, catalogSectionId: null, shortCode: ' ' }],
      }),
    ).resolves.toEqual({
      ok: false,
      fieldErrors: { [`codes.${PRIMARY_1}`]: 'validation.required' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('services: unticked and reticked ones are saved before the new ones', async () => {
    const SERVICE = '0193b1c2-7a00-7000-8000-000000000801';
    fetchMock
      .mockResolvedValueOnce(Response.json({ id: SERVICE }))
      .mockResolvedValueOnce(Response.json({ id: 'x' }, { status: 201 }))
      .mockResolvedValueOnce(progress({ step: 'DONE', establishmentId: null }));
    const { saveServices } = await import('./actions');
    await expect(
      saveServices({
        tenantId: TENANT,
        mode: 'wizard',
        establishmentId: E1,
        rows: [{ type: 'CLUB', nameFr: 'Club', nameAr: '' }],
        active: [{ id: SERVICE, version: 3, active: false }],
      }),
    ).resolves.toEqual({ ok: true, next: '/setup/done' });
    expect([call(0).method, call(1).method]).toEqual(['PATCH', 'POST']);
    expect(await call(0).json()).toEqual({ version: 3, active: false });
  });

  it('services: stops at the first failure, reports the row and how many were created', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ id: 'x' }, { status: 201 }))
      .mockResolvedValueOnce(problem(409, 'service.duplicateName'));
    const { saveServices } = await import('./actions');
    await expect(
      saveServices({
        tenantId: TENANT,
        mode: 'wizard',
        establishmentId: E1,
        rows: [
          { type: 'CANTEEN', nameFr: 'Cantine', nameAr: 'المطعم المدرسي' },
          { type: 'OTHER', nameFr: 'Cantine', nameAr: '' },
          { type: 'CLUB', nameFr: 'Club', nameAr: '' },
        ],
      }),
    ).resolves.toEqual({
      ok: false,
      code: 'service.duplicateName',
      created: 1,
      fieldErrors: { 'services[1].nameFr': 'service.duplicateName' },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('done: setup.incomplete is returned; success goes home', async () => {
    fetchMock.mockResolvedValueOnce(problem(409, 'setup.incomplete'));
    const { finishSetup } = await import('./actions');
    await expect(finishSetup({ tenantId: TENANT })).resolves.toEqual({
      ok: false,
      code: 'setup.incomplete',
    });
    fetchMock.mockResolvedValueOnce(progress(null, true));
    await expect(finishSetup({ tenantId: TENANT })).resolves.toEqual({ ok: true, next: '/' });
    expect(await call(1).json()).toEqual({ step: 'DONE' });
  });

  it('establishments: one per cycle (Decision 1), partial failure reports what was created', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ id: E1 }, { status: 201 }))
      .mockResolvedValueOnce(problem(409, 'establishment.duplicateName'));
    const { createEstablishments } = await import('./actions');
    const base = {
      nameAr: '',
      addressFr: '',
      addressAr: '',
      phone: '',
      directorNameFr: '',
      directorNameAr: '',
      authorizationNumber: '',
    };
    await expect(
      createEstablishments({
        tenantId: TENANT,
        items: [
          { ...base, nameFr: 'A — Primaire', cycles: ['PRIMARY'] },
          { ...base, nameFr: 'A — Secondaire', cycles: ['SECONDARY'] },
        ],
      }),
    ).resolves.toEqual({ ok: false, code: 'establishment.duplicateName', created: 1 });
    expect(await call(0).json()).toMatchObject({
      nameFr: 'A — Primaire',
      cycles: ['PRIMARY'],
      phone: null,
    });
  });
});
