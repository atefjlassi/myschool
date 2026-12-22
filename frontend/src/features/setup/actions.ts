'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireSession } from '@/lib/auth/get-session';
import type { Session } from '@/lib/auth/session';
import { pairKey } from './catalog-label';
import * as api from './mutations';
import {
  academicYearSchema,
  classBatchSchema,
  classUpdateSchema,
  establishmentSchema,
  fieldErrorsOf,
  offeredLevelSelectionSchema,
  offeredLevelUpdateSchema,
  organizationProfileSchema,
  type ServiceInput,
  serviceSchema,
  serviceUpdateSchema,
  uuid,
  version,
} from './schemas';
import { afterStepHref, settingsHref } from './steps';
import type { ActionFailure, ActionResult, SetupStep } from './types';

/**
 * Server Actions of the setup wizard and the Settings pages (design §8.5). Each one: session →
 * tenant check against the form's `tenantId` (F-002 §6) → zod → API → revalidate. The role check
 * is the backend's (a 403 shows the forbidden page); pages already hide what the role can't do.
 * In `wizard` mode a successful save also completes the step and returns the next step's path.
 */
export type Mode = 'wizard' | 'settings';

const modeSchema = z.enum(['wizard', 'settings']);
const INVALID: ActionFailure = { ok: false, code: 'request.invalid' };

async function guard(tenantId: unknown): Promise<Session | ActionFailure> {
  const session = await requireSession();
  if (typeof tenantId !== 'string' || session.activeTenantId !== tenantId) {
    return { ok: false, code: 'tenant.changed' };
  }
  return session;
}

function isFailure(value: Session | ActionFailure): value is ActionFailure {
  return 'ok' in value;
}

function revalidate() {
  revalidatePath('/[locale]', 'layout');
}

/** Wizard: completes `step` and returns the next step's path (design §5, §8.5 step 6). */
async function finish(
  session: Session,
  mode: Mode,
  step: SetupStep,
  establishmentId?: string | null,
): Promise<ActionResult> {
  revalidate();
  if (mode === 'settings') return { ok: true };
  const progress = await api.completeSetupStep(session, step, establishmentId);
  if (!progress.ok) return progress;
  return { ok: true, next: afterStepHref(progress.data, establishmentId) };
}

/** Changed fields only (merge PATCH); `initial` is what the form was rendered with. */
function changed<T extends Record<string, unknown>>(next: T, initial: Partial<T> | null) {
  const out: Partial<T> = {};
  for (const [key, value] of Object.entries(next) as Array<[keyof T, T[keyof T]]>) {
    if (value === undefined) continue;
    const before = initial?.[key];
    if (!initial || JSON.stringify(before) !== JSON.stringify(value)) out[key] = value;
  }
  return out;
}

// ------------------------------------------------------------------ steps without data

/** "Suivant" on a step whose data is already saved (establishments, services, done). */
export async function completeStep(input: {
  tenantId: string;
  step: SetupStep;
  establishmentId?: string | null;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const parsed = z
    .object({
      step: z.enum([
        'ORGANIZATION',
        'ESTABLISHMENTS',
        'ACADEMIC_YEAR',
        'LEVELS',
        'CLASSES',
        'SERVICES',
        'DONE',
      ]),
      establishmentId: uuid.nullish(),
    })
    .safeParse(input);
  if (!parsed.success) return INVALID;
  return finish(session, 'wizard', parsed.data.step, parsed.data.establishmentId);
}

// ------------------------------------------------------------------ organization (step 1)

export async function saveOrganizationProfile(input: {
  tenantId: string;
  mode: Mode;
  version: number;
  initial: Record<string, string>;
  values: Record<string, string>;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const mode = modeSchema.safeParse(input.mode);
  const v = version.safeParse(input.version);
  if (!mode.success || !v.success) return INVALID;
  const parsed = organizationProfileSchema.safeParse(input.values ?? {});
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const initial = organizationProfileSchema.safeParse(input.initial ?? {});
  const patch = changed(parsed.data, initial.success ? initial.data : null);
  if (Object.keys(patch).length > 0) {
    const result = await api.updateOrganizationProfile(session, { version: v.data, ...patch });
    if (!result.ok) return result;
  }
  return finish(session, mode.data, 'ORGANIZATION');
}

// ------------------------------------------------------------------ establishments (step 2)

/**
 * Creates one establishment, or one per cycle (Decision 1 "no"): the client sends 1..4 items.
 * Created in order; a failure stops there and reports how many were created (they stay).
 */
export async function createEstablishments(input: {
  tenantId: string;
  items: Array<Record<string, unknown>>;
}): Promise<ActionResult & { created?: number }> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 4) {
    return INVALID;
  }
  const parsedItems = [];
  for (const item of input.items) {
    const parsed = establishmentSchema.safeParse(item);
    if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
    parsedItems.push(parsed.data);
  }
  let created = 0;
  for (const item of parsedItems) {
    const result = await api.createEstablishment(session, item);
    if (!result.ok) {
      if (created > 0) revalidate();
      return { ...result, created };
    }
    created++;
  }
  revalidate();
  return { ok: true };
}

export async function updateEstablishment(input: {
  tenantId: string;
  establishmentId: string;
  version: number;
  initial: Record<string, unknown>;
  values: Record<string, unknown>;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const id = uuid.safeParse(input.establishmentId);
  const v = version.safeParse(input.version);
  if (!id.success || !v.success) return INVALID;
  const parsed = establishmentSchema.safeParse(input.values);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const initial = establishmentSchema.safeParse(input.initial);
  const patch = changed(parsed.data, initial.success ? initial.data : null);
  if (Object.keys(patch).length > 0) {
    const result = await api.updateEstablishment(session, id.data, { version: v.data, ...patch });
    if (!result.ok) return result;
  }
  revalidate();
  return { ok: true };
}

export async function deleteEstablishment(input: {
  tenantId: string;
  establishmentId: string;
  version: number;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const id = uuid.safeParse(input.establishmentId);
  const v = version.safeParse(input.version);
  if (!id.success || !v.success) return INVALID;
  const result = await api.deleteEstablishment(session, id.data, v.data);
  revalidate();
  return result.ok ? { ok: true } : result;
}

// ------------------------------------------------------------------ academic year (step 3)

export async function saveAcademicYear(input: {
  tenantId: string;
  mode: Mode;
  establishmentId: string;
  existing: { id: string; version: number } | null;
  values: unknown;
}): Promise<ActionResult & { academicYearId?: string }> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const mode = modeSchema.safeParse(input.mode);
  const id = uuid.safeParse(input.establishmentId);
  const existing = z.object({ id: uuid, version }).nullable().safeParse(input.existing);
  if (!mode.success || !id.success || !existing.success) return INVALID;
  const parsed = academicYearSchema.safeParse(input.values);
  if (!parsed.success) return { ok: false, fieldErrors: fieldErrorsOf(parsed.error) };
  const result = await api.saveAcademicYear(session, id.data, existing.data, parsed.data);
  if (!result.ok) return result;
  const done = await finish(session, mode.data, 'ACADEMIC_YEAR', id.data);
  if (!done.ok) return done;
  // Settings: a new year opens its own page.
  if (mode.data === 'settings' && !existing.data) {
    return { ok: true, next: `${settingsHref(id.data, 'ACADEMIC_YEAR')}?year=${result.data.id}` };
  }
  return { ...done, academicYearId: result.data.id };
}

export async function deleteAcademicYear(input: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  version: number;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const ids = z.object({ establishmentId: uuid, academicYearId: uuid, version }).safeParse(input);
  if (!ids.success) return INVALID;
  const { establishmentId, academicYearId, version: v } = ids.data;
  const result = await api.deleteAcademicYear(session, establishmentId, academicYearId, v);
  revalidate();
  return result.ok ? { ok: true } : result;
}

// ------------------------------------------------------------------ offered levels (step 4)

const yearRef = z.object({ establishmentId: uuid, academicYearId: uuid });

const levelChangesSchema = yearRef.extend({
  mode: modeSchema,
  selection: offeredLevelSelectionSchema,
  selectionChanged: z.boolean(),
  deactivate: z.array(z.object({ id: uuid, version })).max(100),
  activate: z.array(uuid).max(100),
  codes: z
    .array(
      z.object({
        catalogLevelId: uuid,
        catalogSectionId: uuid.nullable(),
        shortCode: z.string(),
      }),
    )
    .max(100),
});

/**
 * Saves the level table (AC-5, AC-6, AC-8a), in this order: deactivate the unticked levels that
 * have classes (their classes follow), set the selection, then reactivate and rename. The `PUT`
 * keeps the `active` flag and returns the pairs with their current `version`. The API has no single
 * request for all of it: a failure stops there, what was saved stays and the table is reloaded.
 */
export async function saveOfferedLevels(
  input: { tenantId: string } & z.input<typeof levelChangesSchema>,
): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const parsed = levelChangesSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const { mode, establishmentId, academicYearId, selection, activate } = parsed.data;
  const codeErrors: Record<string, string> = {};
  const codes = new Map<string, string>();
  for (const c of parsed.data.codes) {
    const key = pairKey(c.catalogLevelId, c.catalogSectionId);
    const code = offeredLevelUpdateSchema.shape.shortCode.safeParse(c.shortCode);
    if (code.success && code.data) codes.set(key, code.data);
    else if (!code.success) codeErrors[`codes.${key}`] = code.error.issues[0].message;
  }
  if (Object.keys(codeErrors).length > 0) return { ok: false, fieldErrors: codeErrors };

  for (const level of parsed.data.deactivate) {
    const result = await api.updateOfferedLevel(
      session,
      establishmentId,
      academicYearId,
      level.id,
      { version: level.version, active: false },
    );
    if (!result.ok) {
      revalidate();
      return result;
    }
  }
  if (parsed.data.selectionChanged || activate.length > 0 || codes.size > 0) {
    const result = await api.setOfferedLevels(session, establishmentId, academicYearId, selection);
    if (!result.ok) {
      revalidate();
      return result;
    }
    for (const level of result.data) {
      const key = pairKey(level.catalogLevelId, level.catalogSectionId);
      const shortCode = codes.get(key);
      const patch = {
        ...(activate.includes(level.id) && !level.active ? { active: true } : {}),
        ...(shortCode && shortCode !== level.shortCode ? { shortCode } : {}),
      };
      if (Object.keys(patch).length === 0) continue;
      const updated = await api.updateOfferedLevel(
        session,
        establishmentId,
        academicYearId,
        level.id,
        { version: level.version, ...patch },
      );
      if (!updated.ok) {
        revalidate();
        const error = updated.fieldErrors?.shortCode;
        return error ? { ...updated, fieldErrors: { [`codes.${key}`]: error } } : updated;
      }
    }
  }
  return finish(session, mode, 'LEVELS', establishmentId);
}

/** "Personnaliser": label, short code or active flag of one offered level. */
export async function updateOfferedLevel(input: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  offeredLevelId: string;
  patch: unknown;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const ref = yearRef.extend({ offeredLevelId: uuid }).safeParse(input);
  const patch = offeredLevelUpdateSchema.safeParse(input.patch);
  if (!ref.success) return INVALID;
  if (!patch.success) return { ok: false, fieldErrors: fieldErrorsOf(patch.error) };
  const { establishmentId, academicYearId, offeredLevelId } = ref.data;
  const result = await api.updateOfferedLevel(
    session,
    establishmentId,
    academicYearId,
    offeredLevelId,
    patch.data,
  );
  revalidate();
  return result.ok ? { ok: true } : result;
}

export async function deleteOfferedLevel(input: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  offeredLevelId: string;
  version: number;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const ref = yearRef.extend({ offeredLevelId: uuid, version }).safeParse(input);
  if (!ref.success) return INVALID;
  const { establishmentId, academicYearId, offeredLevelId, version: v } = ref.data;
  const result = await api.deleteOfferedLevel(
    session,
    establishmentId,
    academicYearId,
    offeredLevelId,
    v,
  );
  revalidate();
  return result.ok ? { ok: true } : result;
}

// ------------------------------------------------------------------ classes (step 5)

/** AC-7: posts the generated rows in one atomic batch; none in wizard mode = just complete. */
export async function createClasses(input: {
  tenantId: string;
  mode: Mode;
  establishmentId: string;
  academicYearId: string;
  rows: unknown[];
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const mode = modeSchema.safeParse(input.mode);
  const ref = yearRef.safeParse(input);
  if (!mode.success || !ref.success || !Array.isArray(input.rows)) return INVALID;
  const { establishmentId, academicYearId } = ref.data;
  if (input.rows.length > 0) {
    const batch = classBatchSchema.safeParse({ classes: input.rows });
    if (!batch.success) return { ok: false, fieldErrors: fieldErrorsOf(batch.error) };
    const result = await api.createSchoolClasses(
      session,
      establishmentId,
      academicYearId,
      batch.data,
    );
    if (!result.ok) return result;
  } else if (mode.data === 'settings') {
    return { ok: true };
  }
  return finish(session, mode.data, 'CLASSES', establishmentId);
}

export async function updateClass(input: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  schoolClassId: string;
  patch: unknown;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const ref = yearRef.extend({ schoolClassId: uuid }).safeParse(input);
  const patch = classUpdateSchema.safeParse(input.patch);
  if (!ref.success) return INVALID;
  if (!patch.success) return { ok: false, fieldErrors: fieldErrorsOf(patch.error) };
  const { establishmentId, academicYearId, schoolClassId } = ref.data;
  const result = await api.updateSchoolClass(
    session,
    establishmentId,
    academicYearId,
    schoolClassId,
    patch.data,
  );
  revalidate();
  return result.ok ? { ok: true } : result;
}

export async function deleteClass(input: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  schoolClassId: string;
  version: number;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const ref = yearRef.extend({ schoolClassId: uuid, version }).safeParse(input);
  if (!ref.success) return INVALID;
  const { establishmentId, academicYearId, schoolClassId, version: v } = ref.data;
  const result = await api.deleteSchoolClass(
    session,
    establishmentId,
    academicYearId,
    schoolClassId,
    v,
  );
  revalidate();
  return result.ok ? { ok: true } : result;
}

// ------------------------------------------------------------------ services (step 6)

/**
 * (De)activates the `active` services, then creates the new rows in order; a failure stops there
 * with the error on that row (`services[i].nameFr`) and how many were created before it. Nothing to
 * save is allowed (§8.4).
 */
export async function saveServices(input: {
  tenantId: string;
  mode: Mode;
  establishmentId: string;
  rows: unknown[];
  active?: Array<{ id: string; version: number; active: boolean }>;
}): Promise<ActionResult & { created?: number }> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const mode = modeSchema.safeParse(input.mode);
  const id = uuid.safeParse(input.establishmentId);
  if (!mode.success || !id.success || !Array.isArray(input.rows) || input.rows.length > 50) {
    return INVALID;
  }
  const rows: ServiceInput[] = [];
  const fieldErrors: Record<string, string> = {};
  input.rows.forEach((row, i) => {
    const parsed = serviceSchema.safeParse(row);
    if (parsed.success) rows.push(parsed.data);
    else
      for (const [field, code] of Object.entries(fieldErrorsOf(parsed.error)))
        fieldErrors[`services[${i}].${field}`] = code;
  });
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  const active = z
    .array(z.object({ id: uuid, version, active: z.boolean() }))
    .max(100)
    .safeParse(input.active ?? []);
  if (!active.success) return INVALID;
  for (const { id: serviceId, ...patch } of active.data) {
    const result = await api.updateSchoolService(session, id.data, serviceId, patch);
    if (!result.ok) {
      revalidate();
      return result;
    }
  }
  let created = 0;
  for (const row of rows) {
    const result = await api.createSchoolService(session, id.data, row);
    if (!result.ok) {
      revalidate();
      const code = result.code;
      return {
        ...result,
        created,
        ...(code === 'service.duplicateName'
          ? { fieldErrors: { [`services[${created}].nameFr`]: code } }
          : {}),
      };
    }
    created++;
  }
  if (mode.data === 'settings') {
    revalidate();
    return { ok: true };
  }
  return finish(session, 'wizard', 'SERVICES', id.data);
}

export async function updateService(input: {
  tenantId: string;
  establishmentId: string;
  schoolServiceId: string;
  patch: unknown;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const ref = z.object({ establishmentId: uuid, schoolServiceId: uuid }).safeParse(input);
  const patch = serviceUpdateSchema.safeParse(input.patch);
  if (!ref.success) return INVALID;
  if (!patch.success) return { ok: false, fieldErrors: fieldErrorsOf(patch.error) };
  const result = await api.updateSchoolService(
    session,
    ref.data.establishmentId,
    ref.data.schoolServiceId,
    patch.data,
  );
  revalidate();
  return result.ok ? { ok: true } : result;
}

export async function deleteService(input: {
  tenantId: string;
  establishmentId: string;
  schoolServiceId: string;
  version: number;
}): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  const ref = z.object({ establishmentId: uuid, schoolServiceId: uuid, version }).safeParse(input);
  if (!ref.success) return INVALID;
  const result = await api.deleteSchoolService(
    session,
    ref.data.establishmentId,
    ref.data.schoolServiceId,
    ref.data.version,
  );
  revalidate();
  return result.ok ? { ok: true } : result;
}

// ------------------------------------------------------------------ done (step 7)

/** `DONE` (owner): on `setup.incomplete` the page lists the missing steps. */
export async function finishSetup(input: { tenantId: string }): Promise<ActionResult> {
  const session = await guard(input?.tenantId);
  if (isFailure(session)) return session;
  return finish(session, 'wizard', 'DONE');
}
