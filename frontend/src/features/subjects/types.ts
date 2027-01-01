import type { components } from '@/lib/api/schema';

type S = components['schemas'];

export type Subject = S['Subject'];
export type SubjectNames = S['SubjectNames'];
export type LevelSubject = S['LevelSubject'];
export type LevelSubjects = S['LevelSubjects'];
export type LevelSubjectState = S['LevelSubjectState'];
export type LevelSubjectSummary = S['LevelSubjectSummary'];
export type LevelSubjectOverview = S['LevelSubjectOverview'];
export type UsualSubjects = S['UsualSubjects'];
export type SubjectTeacher = S['SubjectTeacher'];

/** A school year of one school. */
export type YearPath = { establishmentId: string; academicYearId: string };
/** A level of a school year. */
export type LevelPath = YearPath & { offeredLevelId: string };

/** Why nothing can be changed. */
export type ReadOnly = 'ended' | 'suspended' | null;
