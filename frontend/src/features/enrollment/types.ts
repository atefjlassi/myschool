import type { components } from '@/lib/api/schema';
import type { PersonNames } from '@/features/students/types';

type Schemas = components['schemas'];

export type ClassOverview = Schemas['ClassOverview'];
export type ClassOverviewLevel = Schemas['ClassOverviewLevel'];
export type ClassOverviewClass = Schemas['ClassOverviewClass'];
export type CurrentEnrollment = Schemas['CurrentEnrollment'];
export type Enrollment = Schemas['Enrollment'];
export type EnrollmentList = Schemas['EnrollmentList'];
export type EnrollmentLevel = Schemas['EnrollmentLevel'];
export type EnrollmentPlacement = Schemas['EnrollmentPlacement'];

export type YearOption = { id: string; label: string; startDate: string; endDate: string };

/** Answer of `/bff/class-overview`: the open years, the one shown, its levels and classes. */
export type PlacementData = {
  years: YearOption[];
  year: YearOption | null;
  levels: ClassOverviewLevel[];
};

/** A student who can be put in a class (answer of `/bff/class-candidates`). */
export type Candidate = PersonNames & {
  id: string;
  matricule: string;
  age?: number | null;
  gender?: Schemas['Gender'] | null;
  /** Given for the subscribers of a service (F-104). */
  className?: string | null;
};
export type CandidateKind = 'WITHOUT_CLASS' | 'NOT_ENROLLED';
export type CandidatePage = { total: number; students: Candidate[] };

/** Most candidates shown and added at once (API limit, F-103 AC-16). */
export const MAX_CANDIDATES = 100;
