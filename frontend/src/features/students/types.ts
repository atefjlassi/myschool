import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];

export type PersonNames = Schemas['PersonNames'];
export type EstablishmentRef = Schemas['EstablishmentRef'];
export type StudentListItem = Schemas['StudentListItem'];
export type StudentPage = Schemas['StudentPage'];
export type PlanUsage = Schemas['PlanUsage'];
export type RelatedStudent = Schemas['RelatedStudent'];
export type Guardian = Schemas['Guardian'];
export type StudentDetail = Schemas['StudentDetail'];
export type StudentFamily = Schemas['StudentFamily'];
export type FamilyListItem = Schemas['FamilyListItem'];
export type FamilyPage = Schemas['FamilyPage'];
export type FamilyDetail = Schemas['FamilyDetail'];
export type FamilyLookupResult = Schemas['FamilyLookupResult'];
export type FamilyLookupFamily = Schemas['FamilyLookupFamily'];
export type FamilyLookupGuardian = Schemas['FamilyLookupGuardian'];
export type DuplicateStudent = Schemas['DuplicateStudent'];
export type HistoryEvent = Schemas['HistoryEvent'];
export type HistoryEventPage = Schemas['HistoryEventPage'];
export type StudentNumbering = Schemas['StudentNumbering'];
export type StudentAction = Schemas['StudentAction'];
export type FamilyAction = Schemas['FamilyAction'];
export type DocumentGap = Schemas['DocumentGap'];
export type GuardianRelationship = Schemas['GuardianRelationship'];
export type Gender = Schemas['Gender'];
export type ArchiveReason = Schemas['ArchiveReason'];
export type StudentStatusFilter = Schemas['StudentStatusFilter'];
export type FamilyListFilter = Schemas['FamilyListFilter'];
export type PageMetadata = Schemas['PageMetadata'];
export type MembershipRole = Schemas['MembershipRole'];

export const RELATIONSHIPS: readonly GuardianRelationship[] = [
  'FATHER',
  'MOTHER',
  'LEGAL_GUARDIAN',
  'GRANDPARENT',
  'OTHER',
];
export const GENDERS: readonly Gender[] = ['MALE', 'FEMALE'];
export const ARCHIVE_REASONS: readonly ArchiveReason[] = ['LEFT', 'TRANSFERRED', 'OTHER'];
/** Design §3.7, AC-13. */
export const MAX_GUARDIANS = 4;

/** The running school year of a student, whose fees an archive or a move changes (F-104). */
export type RunningFees = {
  establishmentId: string;
  academicYearId: string;
  /** Labels of the later years the student is enrolled in. */
  laterYears: string[];
  /** OWNER or DIRECTOR there: decides on the months already paid (F-105 AC-30). */
  canDecide?: boolean;
};

/**
 * Failure of a students Server Action: the translated `code`, field errors keyed by API path
 * (`guardians[0].phone`, `student.lastNameFr`) and, for `student.possibleDuplicate`, the matches
 * shown by the duplicate dialog.
 */
export type ActionFailure = {
  ok: false;
  code?: string;
  fieldErrors?: Record<string, string>;
  duplicates?: DuplicateStudent[];
};

/** Success: optionally the path to open next (`router.push`), otherwise the page is refreshed. */
export type ActionSuccess = { ok: true; next?: string };
export type ActionResult = ActionSuccess | ActionFailure;
