import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];

export type SetupStep = Schemas['SetupStep'];
export type SetupStepRef = Schemas['SetupStepRef'];
export type SetupProgress = Schemas['SetupProgress'];
export type EstablishmentSetupProgress = Schemas['EstablishmentSetupProgress'];
export type OrganizationProfile = Schemas['OrganizationProfile'];
export type OrganizationProfileUpdateRequest = Schemas['OrganizationProfileUpdateRequest'];
export type Catalog = Schemas['Catalog'];
export type CatalogCycle = Schemas['CatalogCycle'];
export type CatalogLevel = Schemas['CatalogLevel'];
export type CatalogSection = Schemas['CatalogSection'];
export type CatalogSchoolYear = Schemas['CatalogSchoolYear'];
export type EstablishmentAcademicOverview = Schemas['EstablishmentAcademicOverview'];
export type Cycle = Schemas['Cycle'];
export type Establishment = Schemas['Establishment'];
export type EstablishmentCreateRequest = Schemas['EstablishmentCreateRequest'];
export type EstablishmentUpdateRequest = Schemas['EstablishmentUpdateRequest'];
export type AcademicYear = Schemas['AcademicYear'];
export type AcademicYearRequest = Schemas['AcademicYearRequest'];
export type OfferedLevel = Schemas['OfferedLevel'];
export type OfferedLevelSelection = Schemas['OfferedLevelSelection'];
export type OfferedLevelUpdateRequest = Schemas['OfferedLevelUpdateRequest'];
export type SchoolClass = Schemas['SchoolClass'];
export type SchoolClassUpdateRequest = Schemas['SchoolClassUpdateRequest'];
export type SchoolService = Schemas['SchoolService'];
export type SchoolServiceType = Schemas['SchoolServiceType'];
export type SchoolServiceUpdateRequest = Schemas['SchoolServiceUpdateRequest'];

export const CYCLES: readonly Cycle[] = ['PRESCHOOL', 'PRIMARY', 'PREPARATORY', 'SECONDARY'];

/** Suggested service types (step 6); `OTHER` is the custom row. */
export const SUGGESTED_SERVICE_TYPES: readonly SchoolServiceType[] = [
  'CANTEEN',
  'TRANSPORT',
  'DAYCARE',
  'STUDY',
  'CLUB',
];

export const SERVICE_TYPES: readonly SchoolServiceType[] = [...SUGGESTED_SERVICE_TYPES, 'OTHER'];

/** Error result of a setup Server Action: `errors.codes.*` code and API-style field paths. */
export type ActionFailure = {
  ok: false;
  code?: string;
  /** `{ "terms[1].startDate": "term.overlap" }`, `{ "classes[0].name": "class.duplicateName" }` */
  fieldErrors?: Record<string, string>;
  /** `offeredLevel.inUse`: ids of the offered levels that still have classes (AC-8). */
  inUse?: string[];
};

/** Result of a setup Server Action; `next` is the wizard path to open (without locale). */
export type ActionResult = { ok: true; next?: string } | ActionFailure;
