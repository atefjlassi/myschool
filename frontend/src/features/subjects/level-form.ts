import {
  parseCoefficient,
  sameCoefficient,
  showCoefficient,
  totalCoefficient,
} from './coefficient';
import type { LevelSubjects, SubjectNames } from './types';

/** One line of the form of a level. */
export type Row = {
  subjectId: string;
  names: SubjectNames;
  /** `LevelSubject.id`; none for a subject added here. */
  id: string | null;
  counted: boolean;
  /** As typed, with a comma. */
  coefficient: string;
  /** Teachers who have it today. */
  teachers: number;
  /** Taken out when the level is saved; the line stays until then. */
  gone: boolean;
};

export function rowsOf(level: LevelSubjects): Row[] {
  return level.subjects.map((s) => ({
    subjectId: s.subjectId,
    names: s.names,
    id: s.id,
    counted: s.counted,
    coefficient: showCoefficient(s.coefficient),
    teachers: s.teacherCount,
    gone: false,
  }));
}

export const newRow = (subjectId: string, names: SubjectNames, counted: boolean): Row => ({
  subjectId,
  names,
  id: null,
  counted,
  coefficient: '',
  teachers: 0,
  gone: false,
});

/** The coefficient cannot be saved. */
export const isWrong = (row: Row): boolean =>
  !row.gone && row.counted && parseCoefficient(row.coefficient) === undefined;

export const isMissing = (row: Row): boolean =>
  !row.gone && row.counted && row.coefficient.trim() === '';

/** Subjects whose line is not as it was saved. */
export function changedRows(base: LevelSubjects, rows: readonly Row[]): Set<string> {
  const saved = new Map(base.subjects.map((s) => [s.subjectId, s]));
  const changed = new Set<string>();
  for (const row of rows) {
    const before = saved.get(row.subjectId);
    const typed = row.counted ? parseCoefficient(row.coefficient) : null;
    if (
      !before ||
      row.gone ||
      before.counted !== row.counted ||
      typed === undefined ||
      !sameCoefficient(before.coefficient ?? null, typed)
    ) {
      changed.add(row.subjectId);
    }
  }
  return changed;
}

/** The order of what was there and stays is another one. */
export function isReordered(base: LevelSubjects, rows: readonly Row[]): boolean {
  const kept = rows.filter((r) => !r.gone).map((r) => r.subjectId);
  const before = base.subjects.map((s) => s.subjectId).filter((id) => kept.includes(id));
  const after = kept.filter((id) => before.includes(id));
  return before.some((id, i) => id !== after[i]);
}

export const changeCount = (base: LevelSubjects, rows: readonly Row[]): number =>
  changedRows(base, rows).size + (isReordered(base, rows) ? 1 : 0);

export const totalOf = (rows: readonly Row[]): string =>
  totalCoefficient(
    rows.map((r) => (r.gone || !r.counted ? null : (parseCoefficient(r.coefficient) ?? null))),
  );

/** `rows` with the subject one place up (-1) or down (+1). */
export function moved(rows: readonly Row[], subjectId: string, step: -1 | 1): Row[] {
  const from = rows.findIndex((r) => r.subjectId === subjectId);
  const to = from + step;
  if (from < 0 || to < 0 || to >= rows.length) return [...rows];
  const next = [...rows];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export type LevelInput = {
  version: number;
  subjects: Array<{ subjectId: string; counted: boolean; coefficient: string | null }>;
  confirmedWithdrawals: string[];
};

/** Call it when no line is wrong. A subject removed although teachers have it was confirmed in a window. */
export function inputOf(version: number, rows: readonly Row[]): LevelInput {
  return {
    version,
    subjects: rows
      .filter((r) => !r.gone)
      .map((r) => ({
        subjectId: r.subjectId,
        counted: r.counted,
        coefficient: r.counted ? (parseCoefficient(r.coefficient) ?? null) : null,
      })),
    confirmedWithdrawals: rows.flatMap((r) => (r.gone && r.id && r.teachers > 0 ? [r.id] : [])),
  };
}

/** A subject taken out in `before` is back in `after`. */
export const cameBack = (before: readonly Row[], after: readonly Row[]): boolean =>
  before.some((r) => r.gone && after.some((a) => a.subjectId === r.subjectId && !a.gone));

export type Difference = {
  subjectId: string;
  names: SubjectNames;
  /** `null`: not in the level. */
  saved: { counted: boolean; coefficient: string | null } | null;
  mine: { counted: boolean; coefficient: string } | null;
};

/** AC-10: where what somebody else saved and what is typed here do not agree. */
export function differences(fresh: LevelSubjects, rows: readonly Row[]): Difference[] {
  const found: Difference[] = [];
  const mine = new Map(rows.map((r) => [r.subjectId, r]));
  for (const s of fresh.subjects) {
    const row = mine.get(s.subjectId);
    const saved = { counted: s.counted, coefficient: s.coefficient ?? null };
    if (!row) continue; // added by somebody else: kept in both cases
    const typed = row.counted ? parseCoefficient(row.coefficient) : null;
    if (
      row.gone ||
      row.counted !== s.counted ||
      typed === undefined ||
      !sameCoefficient(saved.coefficient, typed)
    ) {
      found.push({ subjectId: s.subjectId, names: s.names, saved, mine: row.gone ? null : row });
    }
  }
  const there = new Set(fresh.subjects.map((s) => s.subjectId));
  for (const row of rows) {
    if (!there.has(row.subjectId) && !row.gone)
      found.push({ subjectId: row.subjectId, names: row.names, saved: null, mine: row });
  }
  return found;
}

/**
 * What is typed here, on top of what somebody else saved: a subject they added is kept, at the end. A subject taken out
 * here comes back when a teacher received it since: nobody was asked about that teacher (AC-11).
 */
export function onTopOf(fresh: LevelSubjects, rows: readonly Row[]): Row[] {
  const saved = new Map(fresh.subjects.map((s) => [s.subjectId, s]));
  const mine = new Set(rows.map((r) => r.subjectId));
  return [
    ...rows
      .filter((r) => saved.has(r.subjectId) || !r.gone)
      .map((r) => {
        const s = saved.get(r.subjectId);
        const teachers = s?.teacherCount ?? 0;
        return { ...r, id: s?.id ?? null, teachers, gone: r.gone && teachers <= r.teachers };
      }),
    ...rowsOf(fresh).filter((r) => !mine.has(r.subjectId)),
  ];
}
