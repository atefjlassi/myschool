import type { NextRequest } from 'next/server';
import { bffBody, bffContext, bffFailure, bffJson, bffProblem } from '@/features/students/bff';
import type { FamilyLookupResult } from '@/features/students/types';

/**
 * POST /bff/family-lookups `{phone}` (AC-8, spec Design §6.4): the registration's live phone
 * lookup. POST so the phone never appears in a URL or an access log; only `phone` is forwarded.
 * Answers what the callout and sibling mode show (guardians without e-mail, children projected).
 * `429` keeps the backend's `Retry-After` (60 lookups per user per minute).
 */
export async function POST(request: NextRequest) {
  const ctx = await bffContext(request);
  if (!('session' in ctx)) return ctx;
  const body = await bffBody(request);
  const phone = body?.phone;
  if (typeof phone !== 'string' || phone.trim() === '' || phone.length > 30) {
    return ctx.finish(bffProblem(400, 'phone.invalid'));
  }
  try {
    const { data, error, response } = await ctx.api.POST('/api/v1/family-lookups', {
      body: { phone },
    });
    if (!data) return ctx.finish(bffFailure('Family lookup', response, error));
    return ctx.finish(bffJson(project(data)));
  } catch (e) {
    console.error('Family lookup failed', e instanceof Error ? e.name : 'error');
    return ctx.finish(bffProblem(502, 'server.error'));
  }
}

function project(result: FamilyLookupResult): FamilyLookupResult {
  if (!result.found || !result.family) return { found: false };
  const f = result.family;
  return {
    found: true,
    family: {
      id: f.id,
      visible: f.visible,
      guardians: f.guardians.map((g) => ({
        lastNameFr: g.lastNameFr ?? null,
        firstNameFr: g.firstNameFr ?? null,
        lastNameAr: g.lastNameAr ?? null,
        firstNameAr: g.firstNameAr ?? null,
        relationship: g.relationship,
        primary: g.primary,
        phone: f.visible ? (g.phone ?? null) : null,
      })),
      children: f.children,
    },
  };
}
