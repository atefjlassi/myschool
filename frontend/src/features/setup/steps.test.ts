// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  afterStepHref,
  missingEstablishmentSteps,
  missingSteps,
  previousHref,
  resumeStep,
  settingsHref,
  setupSummary,
  STEP_ORDER,
  stepHref,
  stepperGroups,
  stepPosition,
  stepSequence,
} from './steps';
import type { SetupProgress } from './types';

const E1 = '0193b1c2-7a00-7000-8000-000000000501';
const E2 = '0193b1c2-7a00-7000-8000-000000000502';
const AT = '2026-12-17T10:00:00Z';

const est = (id: string, done: string[] = []) => ({
  establishmentId: id,
  nameFr: id === E1 ? 'École A' : 'Lycée B',
  nameAr: null,
  steps: ['ACADEMIC_YEAR', 'LEVELS', 'CLASSES', 'SERVICES'].map((step) => ({
    step: step as 'ACADEMIC_YEAR',
    completedAt: done.includes(step) ? AT : null,
  })),
});

const owner: SetupProgress = {
  completed: false,
  nextStep: { step: 'LEVELS', establishmentId: E1 },
  organizationSteps: [
    { step: 'ORGANIZATION', completedAt: AT },
    { step: 'ESTABLISHMENTS', completedAt: AT },
    { step: 'DONE', completedAt: null },
  ],
  establishments: [est(E1, ['ACADEMIC_YEAR']), est(E2)],
};

const director: SetupProgress = {
  completed: false,
  nextStep: { step: 'ACADEMIC_YEAR', establishmentId: E2 },
  organizationSteps: [],
  establishments: [est(E2)],
};

describe('setup steps (design §5, §8.2)', () => {
  it('has the wizard order', () => {
    expect(STEP_ORDER).toEqual([
      'ORGANIZATION',
      'ESTABLISHMENTS',
      'ACADEMIC_YEAR',
      'LEVELS',
      'CLASSES',
      'SERVICES',
      'DONE',
    ]);
  });

  it('maps steps to wizard and settings paths', () => {
    expect(stepHref({ step: 'ORGANIZATION' })).toBe('/setup/organization');
    expect(stepHref({ step: 'ESTABLISHMENTS' })).toBe('/setup/establishments');
    expect(stepHref({ step: 'ACADEMIC_YEAR', establishmentId: E1 })).toBe(
      `/setup/${E1}/academic-year`,
    );
    expect(stepHref({ step: 'SERVICES', establishmentId: E2 })).toBe(`/setup/${E2}/services`);
    expect(stepHref({ step: 'DONE' })).toBe('/setup/done');
    expect(stepHref(null)).toBe('/setup/done');
    expect(settingsHref(E1, 'ACADEMIC_YEAR')).toBe(`/settings/establishments/${E1}/academic-years`);
  });

  it('owner sequence: organization steps, each establishment, then DONE', () => {
    expect(stepSequence(owner).map((r) => r.step)).toEqual([
      'ORGANIZATION',
      'ESTABLISHMENTS',
      'ACADEMIC_YEAR',
      'LEVELS',
      'CLASSES',
      'SERVICES',
      'ACADEMIC_YEAR',
      'LEVELS',
      'CLASSES',
      'SERVICES',
      'DONE',
    ]);
    expect(previousHref(owner, { step: 'ORGANIZATION' })).toBeNull();
    expect(previousHref(owner, { step: 'ACADEMIC_YEAR', establishmentId: E2 })).toBe(
      `/setup/${E1}/services`,
    );
  });

  it('a DIRECTOR only goes through the steps of their establishments', () => {
    expect(stepSequence(director)).toHaveLength(4);
    expect(stepSequence(director).every((r) => r.establishmentId === E2)).toBe(true);
    expect(previousHref(director, { step: 'ACADEMIC_YEAR', establishmentId: E2 })).toBeNull();
    expect(stepperGroups(director).map((g) => g.key)).toEqual([E2]);
  });

  it('stepper groups mark completed steps', () => {
    const groups = stepperGroups(owner);
    expect(groups.map((g) => g.key)).toEqual(['organization', E1, E2, 'done']);
    expect(groups[1].items.map((i) => i.completed)).toEqual([true, false, false, false]);
    expect(groups[0].items.every((i) => i.completed)).toBe(true);
  });

  it('lists missing steps (DONE excluded)', () => {
    expect(missingSteps(owner)).toHaveLength(7);
    expect(missingSteps(owner)[0]).toEqual({ step: 'LEVELS', establishmentId: E1 });
  });

  it('AC-1a: home proposes the next step while the setup is unfinished', () => {
    expect(resumeStep(owner)).toEqual({ step: 'LEVELS', establishmentId: E1 });
    expect(resumeStep(director)).toEqual({ step: 'ACADEMIC_YEAR', establishmentId: E2 });
    // the director's establishments are ready, the owner has not finished yet
    expect(resumeStep({ ...director, nextStep: null })).toBeNull();
    expect(resumeStep({ ...owner, completed: true, nextStep: null })).toBeNull();
    expect(resumeStep(null)).toBeNull();
  });

  it('counts the steps done and gives the position of each', () => {
    expect(setupSummary(owner)).toEqual({ done: 3, total: 11, percent: 27 });
    expect(setupSummary(director)).toEqual({ done: 0, total: 4, percent: 0 });
    expect(stepPosition(owner, { step: 'CLASSES', establishmentId: E2 })).toEqual({
      number: 9,
      total: 11,
    });
    expect(stepPosition(owner, { step: 'DONE' })).toEqual({ number: 11, total: 11 });
    expect(stepperGroups(owner).flatMap((g) => g.items.map((i) => i.number))).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);
  });

  it('an establishment added after the end is completed on its own, then opens its settings', () => {
    const later = { ...owner, completed: true, nextStep: null };
    expect(missingEstablishmentSteps(later, E1)).toEqual(['LEVELS', 'CLASSES', 'SERVICES']);
    expect(afterStepHref(later, E1)).toBe(`/setup/${E1}/levels`);
    const ready = {
      ...later,
      establishments: [est(E1, ['ACADEMIC_YEAR', 'LEVELS', 'CLASSES', 'SERVICES'])],
    };
    expect(afterStepHref(ready, E1)).toBe(`/settings/establishments/${E1}`);
    expect(afterStepHref(ready)).toBe('/');
    expect(afterStepHref(owner, E1)).toBe(`/setup/${E1}/levels`);
  });
});
