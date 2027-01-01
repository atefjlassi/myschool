import 'server-only';
import type { components } from './schema';

export type ProblemDetail = components['schemas']['ProblemDetail'];

/** Error codes the frontend translates (`errors.codes.*`). Backend codes plus BFF-only ones. */
export const KNOWN_CODES = [
  'auth.unauthenticated',
  'auth.forbidden',
  'auth.providerUnavailable',
  'auth.loginFailed',
  // F-102 BFF: the refresh token is gone or the backend rejected the token
  'auth.sessionExpired',
  'tenant.missing',
  'tenant.forbidden',
  'tenant.switchFailed',
  'tenant.changed',
  'identity.providerUnavailable',
  'request.invalid',
  'request.malformed',
  'request.rateLimited',
  'resource.conflict',
  'organization.notFound',
  'organization.invalidTransition',
  'organization.slugTaken',
  'organization.slugLocked',
  'organization.readOnly',
  'organization.suspended',
  'organization.archived',
  'invitation.notFound',
  'invitation.expired',
  'invitation.alreadyUsed',
  'invitation.revoked',
  'invitation.organizationUnavailable',
  'invitation.alreadyPending',
  'invitation.notPending',
  'invitation.emailMismatch',
  'invitation.accountInOtherOrganization',
  'invitation.alreadyMember',
  // F-107 staff accounts
  'invitation.noLongerValid',
  'staff.memberNotFound',
  'staff.accessNotAllowed',
  'staff.accessExists',
  'staff.accessStopped',
  'staff.ownAccess',
  'staff.accountUnavailable',
  // F-111 teachers
  'teacher.noAccess',
  // F-201 subjects and coefficients
  'subject.notFound',
  'subject.duplicateName',
  'subject.inUse',
  'level.hasSubjects',
  // F-101 establishments & academic structure (design §7)
  'establishment.notFound',
  'academicYear.notFound',
  'offeredLevel.notFound',
  'class.notFound',
  'service.notFound',
  'establishment.duplicateName',
  'establishment.inUse',
  'academicYear.duplicateLabel',
  'academicYear.overlap',
  'academicYear.inUse',
  'offeredLevel.inUse',
  'class.duplicateName',
  'class.inUse',
  'class.overCapacity',
  'class.hasStudents',
  'academicYear.closed',
  'enrollment.notFound',
  'enrollment.alreadyEnrolled',
  'enrollment.ended',
  'enrollment.inUse',
  'import.changed',
  'import.changedSince',
  'import.alreadyUndone',
  'import.notFound',
  'service.duplicateName',
  'service.inUse',
  'setup.stepIncomplete',
  'setup.incomplete',
  'collection.limitExceeded',
  // F-102 students, families, guardians (spec Design §9.4)
  'student.notFound',
  'family.notFound',
  'guardian.notFound',
  'guardian.phoneInUse',
  'guardian.cannotRemovePrimary',
  'family.guardianLimit',
  'family.inUse',
  'student.possibleDuplicate',
  'student.matriculeInUse',
  'student.inUse',
  'student.invalidStatus',
  'phone.invalid',
  // F-104 fee plan, subscriptions, discounts, installments
  'feePlan.notFound',
  'feePlan.alreadyExists',
  'feePlan.active',
  'feePlan.notActive',
  'feePlan.incomplete',
  'fee.notFound',
  'fee.duplicateService',
  'fee.inUse',
  'service.hasSubscribers',
  'service.notPriced',
  'subscription.notFound',
  'subscription.overlap',
  'studentDiscount.notFound',
  'studentDiscount.overlap',
  'family.alreadyStaff',
  'feeReview.notFound',
  'feeReview.decided',
  'installment.notFound',
  'installment.cancelled',
  'installment.paid',
  'installment.alreadyDue',
  // F-105 payments, cheques, credit, refunds, receipts
  'payment.notFound',
  'payment.exceedsInstallment',
  'payment.possibleDuplicate',
  'payment.keyReused',
  'payment.academicYearMissing',
  'payment.cancelled',
  'payment.refunded',
  'paymentMeans.notFound',
  'cheque.invalidStatus',
  'cheque.refunded',
  'creditUse.notFound',
  'creditUse.undone',
  'creditUse.exceedsCredit',
  'refund.notFound',
  'refund.exceedsCredit',
  'refund.cancelled',
  'receipt.arabicNameMissing',
  'server.error',
] as const;

/** Field-level validation codes (`ProblemDetail.errors[].code`, translated as `errors.fields.*`). */
export const FIELD_CODES = [
  'validation.required',
  'validation.invalid',
  'validation.tooLong',
  'validation.format',
  // F-101 (design §6, §7): academic years, offered levels, classes; the last two come in 409s
  'academicYear.labelFormat',
  'academicYear.endBeforeStart',
  'academicYear.tooLong',
  'term.count',
  'term.ordinal',
  'term.endBeforeStart',
  'term.outsideYear',
  'term.overlap',
  'catalog.unknownLevel',
  'offeredLevel.sectionRequired',
  'offeredLevel.sectionNotAllowed',
  'class.offeredLevelInvalid',
  'class.duplicateName',
  'offeredLevel.inUse',
  // F-102 (spec Design §9.4); the last two come in 409s
  'person.nameMissing',
  'person.firstNameMissing',
  'person.lastNameMissing',
  'person.latinOnly',
  'person.arabicOnly',
  'phone.invalid',
  'email.invalid',
  'guardian.phoneRequiredForPrimary',
  'family.primaryGuardianRequired',
  'family.addressTooLong',
  'student.birthDateOutOfRange',
  'student.matriculeFormat',
  'student.notesTooLong',
  'student.archiveDateInFuture',
  'studentNumbering.prefixFormat',
  'guardian.phoneInUse',
  'student.matriculeInUse',
  // F-201; the first one comes in 409s
  'subject.duplicateName',
  'subject.unknown',
  'subject.repeated',
  'coefficient.outOfRange',
  'coefficient.notAllowed',
  'class.levelsDiffer',
  // F-103
  'enrollment.levelInvalid',
  'enrollment.classInvalid',
  'enrollment.dateInvalid',
  'enrollment.notCandidate',
  // F-109: the file, then what changed since it was read
  'import.notXlsx',
  'import.empty',
  'import.noNameColumn',
  'import.tooManyRows',
  'import.tooLarge',
  // F-110: the file, then the rows refused in a 409
  'openingBalance.notTheFile',
  'openingBalance.otherStart',
  'resource.conflict',
  'payment.refunded',
  'student.possibleDuplicate',
  'family.notFound',
  // F-104
  'fee.monthInvalid',
  'fee.periodInvalid',
  'fee.priceMissing',
  'fee.serviceRequired',
  'discount.rateOrAmount',
  'subscription.notEnrolled',
  // the next three come in 409s
  'subscription.overlap',
  'service.notPriced',
  'studentDiscount.overlap',
  // F-105; the first one comes in 409s
  'payment.exceedsInstallment',
  'payment.dateNotAllowed',
  'payment.otherEstablishment',
  'payment.sharingMismatch',
] as const;

export type FieldCode = (typeof FIELD_CODES)[number];

export function toFieldCode(code: unknown): FieldCode {
  return typeof code === 'string' && (FIELD_CODES as readonly string[]).includes(code)
    ? (code as FieldCode)
    : 'validation.invalid';
}

/** `errors[]` of a ProblemDetail as `{ field: code }` (first code per field). */
export function fieldErrorsOf(problem: unknown): Record<string, FieldCode> {
  const out: Record<string, FieldCode> = {};
  if (!isProblemDetail(problem)) return out;
  for (const e of problem.errors ?? []) {
    if (typeof e?.field === 'string' && !(e.field in out)) out[e.field] = toFieldCode(e.code);
  }
  return out;
}

export type ErrorCode = (typeof KNOWN_CODES)[number] | 'unknown';

export function toErrorCode(code: unknown): ErrorCode {
  return typeof code === 'string' && (KNOWN_CODES as readonly string[]).includes(code)
    ? (code as ErrorCode)
    : 'unknown';
}

export function isProblemDetail(value: unknown): value is ProblemDetail {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ProblemDetail).status === 'number' &&
    typeof (value as ProblemDetail).code === 'string'
  );
}

/** Reads the ProblemDetail of a response without consuming it. */
export async function readProblem(response: Response): Promise<ProblemDetail | null> {
  try {
    const body: unknown = await response.clone().json();
    return isProblemDetail(body) ? body : null;
  } catch {
    return null;
  }
}

/** A failed API call with its HTTP status and translated-on-the-client `code`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    operation: string,
  ) {
    super(`${operation} failed with HTTP ${status} (${code})`);
    this.name = 'ApiError';
  }
}

export function apiError(operation: string, response: Response, problem: unknown): ApiError {
  const code = isProblemDetail(problem)
    ? toErrorCode(problem.code)
    : response.status >= 500
      ? 'server.error'
      : 'unknown';
  return new ApiError(response.status, code, operation);
}
