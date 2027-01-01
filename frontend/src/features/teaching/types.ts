import type { ClassOverviewLevel } from '@/features/enrollment/types';
import type { components } from '@/lib/api/schema';

type S = components['schemas'];

export type MyClasses = S['MyClasses'];
export type MyClassSummary = S['MyClassSummary'];
export type MyClass = S['MyClass'];
export type MyPupil = S['MyPupil'];
export type TeacherClasses = S['TeacherClasses'];
export type TeacherClass = S['TeacherClass'];
export type ClassTeacher = S['ClassTeacher'];
export type ClassTeacherList = S['ClassTeacherList'];
export type ClassSubject = S['ClassSubject'];

/** One class of a school year. */
export type ClassPath = { establishmentId: string; academicYearId: string; schoolClassId: string };

/** A teacher in one school. */
export type TeacherIn = { userId: string; establishmentId: string };

/** The classes of a teacher in one school that this user manages. */
export type TeacherSchool = {
  id: string;
  label: string;
  /** `null`: failed to load. */
  data: TeacherClasses | null;
  /** The classes to choose from, by level. */
  levels: readonly ClassOverviewLevel[];
};
