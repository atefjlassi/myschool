import type { SetupProgress, SetupStep } from './types';

/** Wizard step order (design §5): organization steps, per establishment steps, then `DONE`. */
export const ORGANIZATION_STEPS = ['ORGANIZATION', 'ESTABLISHMENTS'] as const;
export const ESTABLISHMENT_STEPS = ['ACADEMIC_YEAR', 'LEVELS', 'CLASSES', 'SERVICES'] as const;
export type EstablishmentStep = (typeof ESTABLISHMENT_STEPS)[number];

export const STEP_ORDER: readonly SetupStep[] = [
  ...ORGANIZATION_STEPS,
  ...ESTABLISHMENT_STEPS,
  'DONE',
];

/** URL segment of each establishment step under `/setup/{establishmentId}/…`. */
export const STEP_SEGMENT: Record<EstablishmentStep, string> = {
  ACADEMIC_YEAR: 'academic-year',
  LEVELS: 'levels',
  CLASSES: 'classes',
  SERVICES: 'services',
};

/** URL segment of each establishment step under `/settings/establishments/{id}/…`. */
export const SETTINGS_SEGMENT: Record<EstablishmentStep, string> = {
  ACADEMIC_YEAR: 'academic-years',
  LEVELS: 'levels',
  CLASSES: 'classes',
  SERVICES: 'services',
};

export type StepRef = { step: SetupStep; establishmentId?: string | null };

export function isEstablishmentStep(step: SetupStep): step is EstablishmentStep {
  return (ESTABLISHMENT_STEPS as readonly string[]).includes(step);
}

/** Wizard path of a step, without the locale prefix; `null` (setup finished) → the done page. */
export function stepHref(ref: StepRef | null | undefined): string {
  if (!ref) return '/setup/done';
  switch (ref.step) {
    case 'ORGANIZATION':
      return '/setup/organization';
    case 'ESTABLISHMENTS':
      return '/setup/establishments';
    case 'DONE':
      return '/setup/done';
    default:
      return ref.establishmentId
        ? `/setup/${ref.establishmentId}/${STEP_SEGMENT[ref.step]}`
        : '/setup/done';
  }
}

/** Settings path of an establishment step (AC-9). */
export function settingsHref(establishmentId: string, step: EstablishmentStep): string {
  return `/settings/establishments/${establishmentId}/${SETTINGS_SEGMENT[step]}`;
}

/** True when the progress belongs to an `OWNER` (organization steps are listed). */
export function isOwnerProgress(progress: SetupProgress): boolean {
  return progress.organizationSteps.length > 0;
}

/**
 * Every step the caller goes through, in order: an `OWNER` gets the organization steps and
 * `DONE`; a `DIRECTOR` only the steps of their establishments (design §5).
 */
export function stepSequence(progress: SetupProgress): Required<StepRef>[] {
  const owner = isOwnerProgress(progress);
  const out: Required<StepRef>[] = [];
  if (owner) for (const step of ORGANIZATION_STEPS) out.push({ step, establishmentId: null });
  for (const e of progress.establishments) {
    for (const step of ESTABLISHMENT_STEPS) out.push({ step, establishmentId: e.establishmentId });
  }
  if (owner) out.push({ step: 'DONE', establishmentId: null });
  return out;
}

function same(a: StepRef, b: StepRef): boolean {
  return a.step === b.step && (a.establishmentId ?? null) === (b.establishmentId ?? null);
}

/** Path of the step before `current` (the "Précédent" button), or null on the first step. */
export function previousHref(progress: SetupProgress, current: StepRef): string | null {
  const sequence = stepSequence(progress);
  const index = sequence.findIndex((ref) => same(ref, current));
  return index > 0 ? stepHref(sequence[index - 1]) : null;
}

/** Completion time of a step in the progress, or null. */
export function completedAt(progress: SetupProgress, ref: StepRef): string | null {
  if (!ref.establishmentId) {
    return progress.organizationSteps.find((s) => s.step === ref.step)?.completedAt ?? null;
  }
  return (
    progress.establishments
      .find((e) => e.establishmentId === ref.establishmentId)
      ?.steps.find((s) => s.step === ref.step)?.completedAt ?? null
  );
}

export type StepperItem = {
  step: SetupStep;
  establishmentId: string | null;
  href: string;
  completed: boolean;
};

export type StepperGroup = {
  /** `organization`, an establishment id, or `done`. */
  key: string;
  /** Establishment names for establishment groups. */
  establishment?: { nameFr: string; nameAr?: string | null };
  items: StepperItem[];
};

/** Stepper data (design §8.2): steps grouped by organization / establishment / done. */
export function stepperGroups(progress: SetupProgress): StepperGroup[] {
  const item = (step: SetupStep, establishmentId: string | null): StepperItem => ({
    step,
    establishmentId,
    href: stepHref({ step, establishmentId }),
    completed: completedAt(progress, { step, establishmentId }) !== null,
  });
  const groups: StepperGroup[] = [];
  if (isOwnerProgress(progress)) {
    groups.push({
      key: 'organization',
      items: ORGANIZATION_STEPS.map((step) => item(step, null)),
    });
  }
  for (const e of progress.establishments) {
    groups.push({
      key: e.establishmentId,
      establishment: { nameFr: e.nameFr, nameAr: e.nameAr },
      items: ESTABLISHMENT_STEPS.map((step) => item(step, e.establishmentId)),
    });
  }
  if (isOwnerProgress(progress)) groups.push({ key: 'done', items: [item('DONE', null)] });
  return groups;
}

/** Steps not completed yet (the done page lists them with links when `DONE` is refused). */
export function missingSteps(progress: SetupProgress): Required<StepRef>[] {
  return stepSequence(progress).filter(
    (ref) => ref.step !== 'DONE' && completedAt(progress, ref) === null,
  );
}

/** AC-1 / design §8.3: the home page sends an `OWNER` with unfinished setup to the wizard. */
export function shouldRedirectToSetup(
  roles: readonly string[],
  progress: Pick<SetupProgress, 'completed'> | null,
): boolean {
  return roles.includes('OWNER') && progress !== null && !progress.completed;
}
