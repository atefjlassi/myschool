import type { components } from '@/lib/api/schema';

type S = components['schemas'];
export type FeePlan = S['FeePlan'];
export type Fee = S['Fee'];
export type FeeInput = S['FeeInput'];
export type FeeKind = S['FeeKind'];
export type FeeRhythm = S['FeeRhythm'];
export type DiscountRulesInput = S['DiscountRulesInput'];
export type DiscountValue = S['DiscountValue'];
export type ChangeEffect = S['FeePlanChangeEffect'];
export type ActivationPreview = S['FeePlanActivationPreview'];
export type Term = S['Term'];

export const RHYTHMS: readonly FeeRhythm[] = ['MONTH', 'TERM', 'ONCE'];

/** Which plan: the tenant of the page, an establishment and a school year. */
export type PlanRef = { tenantId: string; establishmentId: string; academicYearId: string };

/** A level of the school year with its number of students. */
export type PlanLevel = {
  id: string;
  shortCode?: string;
  labelFr: string;
  labelAr: string;
  students: number;
};

/** An active service of the establishment. */
export type PlanService = { id: string; nameFr: string; nameAr?: string | null };

/** Another plan the user may copy (AC-8). */
export type CopySource = { establishmentId: string; academicYearId: string; label: string };

export type ActionFailure = {
  ok: false;
  code?: string;
  fieldErrors?: Record<string, string>;
};
export type ActionResult = { ok: true; next?: string; notCopied?: string[] } | ActionFailure;
export type PreviewResult = { ok: true; effect: ChangeEffect } | ActionFailure;

// ------------------------------------------------------------------ students and families (part E)

export type StudentFees = S['StudentFees'];
export type Installment = S['Installment'];
export type Subscription = S['Subscription'];
export type StudentDiscount = S['StudentDiscount'];
export type DiscountType = S['DiscountType'];
export type FamilyFees = S['FamilyFees'];
export type FamilyFeeChild = S['FamilyFeeChild'];
export type FeeReview = S['FeeReview'];
export type FeeReviewPage = S['FeeReviewPage'];
export type PaidInstallmentsChoice = S['PaidInstallmentsChoice'];
export const PAID_CHOICES = [
  'KEEP',
  'RELEASE',
  'LATER',
] as const satisfies readonly PaidInstallmentsChoice[];
export type StudentFeeEffect = S['StudentFeeEffect'];
export type StudentFeeEffectRequest = S['StudentFeeEffectRequest'];

/** Whose fees: a student in a school year of an establishment. */
export type StudentFeeRef = { establishmentId: string; academicYearId: string; studentId: string };

/** Answer of `/bff/fee-effects`; `effect: null` = no fees there, or a field the API refused. */
export type EffectAnswer = { effect: StudentFeeEffect | null; invalid?: string };

/** A service, with its state: a closed service still has the subscriptions of earlier years. */
export type ServiceRef = PlanService & { active: boolean };

/** Another child of the family who may get the same individual discount (AC-28). */
export type DiscountChild = {
  studentId: string;
  establishmentId: string;
  academicYearId: string;
  name: string;
  /** Fee of the student's plan → the same fee in the child's plan, with its own rhythm. */
  fees: Record<string, { id: string; rhythm: FeeRhythm }>;
};

export type DecisionResult = { ok: true; version: number } | ActionFailure;

/** Home cards of OWNER and DIRECTOR (AC-30). */
export type FeeTodo = {
  drafts: Array<{
    establishmentId: string;
    academicYearId: string;
    year: string;
    establishment: string;
    students: number;
  }>;
  reviews: number;
};
