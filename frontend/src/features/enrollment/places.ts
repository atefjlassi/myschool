import type { ClassOverviewClass, ClassOverviewLevel } from './types';

type Sized = Pick<ClassOverviewClass, 'studentCount' | 'capacity'>;

/** Places of a class (F-103 AC-6): a number of places is a warning, never a limit. */
export type Places =
  | { kind: 'unlimited' }
  | { kind: 'free'; n: number }
  | { kind: 'full' }
  | { kind: 'over'; n: number };

export function placesOf(c: Sized, added = 0): Places {
  if (typeof c.capacity !== 'number') return { kind: 'unlimited' };
  const left = c.capacity - c.studentCount - added;
  if (left > 0) return { kind: 'free', n: left };
  return left === 0 ? { kind: 'full' } : { kind: 'over', n: -left };
}

/** Another class of the level with room for `added` students, the emptiest first. */
export function alternative(
  classes: readonly ClassOverviewClass[],
  classId: string,
  added: number,
): { name: string; free: number } | null {
  const best = classes
    .filter((c) => c.id !== classId)
    .flatMap((c) => {
      const p = placesOf(c);
      return p.kind === 'free' && p.n >= added ? [{ name: c.name, free: p.n }] : [];
    })
    .sort((a, b) => b.free - a.free)[0];
  return best ?? null;
}

export function totals(levels: readonly ClassOverviewLevel[]) {
  let classes = 0;
  let students = 0;
  let withoutClass = 0;
  for (const level of levels) {
    classes += level.classes.length;
    withoutClass += level.withoutClassCount;
    students += level.withoutClassCount;
    for (const c of level.classes) students += c.studentCount;
  }
  return { classes, students, withoutClass };
}

/**
 * One option per level of the national catalog (F-103 AC-18): sections of a level ("2ème année –
 * Sciences", "2ème année – Lettres") share it, so the label is what their names have in common.
 */
export function catalogLevelOptions(
  levels: ReadonlyArray<{ catalogLevelId: string; label: string }>,
): Array<{ value: string; label: string }> {
  const groups = new Map<string, string[]>();
  for (const l of levels) {
    groups.set(l.catalogLevelId, [...(groups.get(l.catalogLevelId) ?? []), l.label]);
  }
  return [...groups].map(([value, labels]) => ({ value, label: commonWords(labels) }));
}

function commonWords(labels: string[]): string {
  const [first, ...rest] = [...new Set(labels)].map((l) => l.split(' '));
  if (rest.length === 0) return first.join(' ');
  let n = 0;
  while (n < first.length && rest.every((words) => words[n] === first[n])) n++;
  const common = first
    .slice(0, n)
    .join(' ')
    .replace(/[\s\-–—:,(]+$/u, '');
  return common || first.join(' ');
}
