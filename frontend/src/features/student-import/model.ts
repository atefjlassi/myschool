import { normalizePhone } from '@/features/students/phone';
import { todayInTunis } from '@/lib/dates';
import type { Gender } from '@/features/students/types';
import type { KnownFamily, StudentImportPreview, StudentImportRequest } from './types';

/**
 * State of the check step (F-109, ADR-0016): the rows live in the browser until they are saved. This
 * file holds the rules, without React: which rows form a family, what blocks a row, what is sent. The
 * server checks everything again.
 */
export type Row = {
  number: number;
  original: string;
  firstName: string;
  father: string;
  lastName: string;
  gender: Gender | '';
  /** As typed, the day first; ISO when the file was readable. */
  birthDate: string;
  /** As typed; E.164 when the file was readable. */
  phone: string;
  secondPhone: string;
  address: string;
  /** The split must be confirmed or corrected. */
  uncertain: boolean;
  excluded: boolean;
  duplicate: boolean;
  /** The user ticked "Importer quand même" on a possible duplicate. */
  duplicateOk: boolean;
  /** Family found in MySchool for `knownPhone`; ignored once the phone changes. */
  known: KnownFamily | null;
  knownPhone: string | null;
  /** Taken out of the family of its phone: a family of its own, without a phone. */
  separated: boolean;
  /** Number of the row whose family it joined by hand. */
  joined: number | null;
};

export type Draft = {
  fileName: string;
  establishmentId: string;
  levelId: string;
  classId: string;
  rows: Row[];
  ignored: Array<{ number: number; text: string }>;
};

export function draftOf(
  preview: StudentImportPreview,
  target: Pick<Draft, 'establishmentId' | 'levelId' | 'classId'>,
): Draft {
  return {
    ...target,
    fileName: preview.fileName,
    ignored: preview.ignoredRows.map((r) => ({ number: r.rowNumber, text: r.text })),
    rows: preview.rows.map((r) => ({
      number: r.rowNumber,
      original: r.originalName,
      firstName: r.firstNameAr ?? '',
      father: r.fatherNameAr ?? '',
      lastName: r.lastNameAr ?? '',
      gender: r.gender ?? '',
      birthDate: shownDate(r.birthDate ?? ''),
      phone: r.phones[0] ?? '',
      secondPhone: r.phones[1] ?? '',
      address: r.addressText ?? '',
      uncertain: r.nameUncertain,
      excluded: false,
      duplicate: r.possibleDuplicate ?? false,
      duplicateOk: false,
      known: r.knownFamily ?? null,
      knownPhone: r.knownFamily ? (r.phones[0] ?? null) : null,
      separated: false,
      joined: null,
    })),
  };
}

/** An ignored line taken back as a student: split as the usual three words, to be checked. */
export function rowFromIgnored(line: { number: number; text: string }): Row {
  const words = line.text.trim().split(/\s+/);
  return {
    number: line.number,
    original: line.text,
    firstName: words[0] ?? '',
    father: words.slice(1, -1).join(' '),
    lastName: words.length > 1 ? words[words.length - 1] : '',
    gender: '',
    birthDate: '',
    phone: '',
    secondPhone: '',
    address: '',
    uncertain: true,
    excluded: false,
    duplicate: false,
    duplicateOk: false,
    known: null,
    knownPhone: null,
    separated: false,
    joined: null,
  };
}

/** A possible duplicate is left out until the user ticks it (AC-8). */
export const isIncluded = (r: Row) => !r.excluded && (!r.duplicate || r.duplicateOk);

export function knownFamilyOf(r: Row): KnownFamily | null {
  return !r.separated && r.known && normalizePhone(r.phone) === r.knownPhone ? r.known : null;
}

const ARABIC = /^[\p{Script=Arabic}\u064B-\u065F\u0670\u0640 -]+$/u;

/** Same limit as the server (F-102 AC-7). */
const MAX_AGE_YEARS = 30;

/** `2018-09-05` → `05/09/2018`; anything else as it is. */
export const shownDate = (value: string) => value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1');

/** `5/9/2018` → `2018-09-05`; `null` when it is not a possible birth date (IMP-008). */
export function parseBirthDate(typed: string, today = todayInTunis()): string | null {
  const m = /^(\d{1,2})\s*[/.\- ]\s*(\d{1,2})\s*[/.\- ]\s*(\d{4})$/.exec(typed.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  // 31/02 is no day: the browser would refuse it, or go on to March
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) return null;
  const oldest = `${Number(today.slice(0, 4)) - MAX_AGE_YEARS}${today.slice(4)}`;
  return iso <= today && iso >= oldest ? iso : null;
}

export type Problem = 'name' | 'father' | 'arabic' | 'birthDate' | 'phone' | 'secondPhone';

/** What must be corrected before saving. A known family already has its father. */
export function problemsOf(r: Row): Problem[] {
  const out: Problem[] = [];
  const names = [r.firstName, r.lastName, r.father].map((n) => n.trim());
  if (!names[0] || !names[1]) out.push('name');
  if (!names[2] && !knownFamilyOf(r)) out.push('father');
  if (names.some((n) => n && !(ARABIC.test(n) && /\p{L}/u.test(n)))) out.push('arabic');
  // A draft kept by the tab since before this column has none.
  if (r.birthDate?.trim() && !parseBirthDate(r.birthDate)) out.push('birthDate');
  if (r.phone.trim() && !normalizePhone(r.phone)) out.push('phone');
  if (r.secondPhone.trim() && !normalizePhone(r.secondPhone)) out.push('secondPhone');
  return out;
}

/** To look at: an unsure split, something to correct, or a possible duplicate. */
export const needsCheck = (r: Row) =>
  !r.excluded && (r.uncertain || problemsOf(r).length > 0 || (r.duplicate && !r.duplicateOk));

/** A separated row leaves its number to the other family: the server allows one family per phone. */
export const phoneOf = (r: Row) => (r.separated ? null : normalizePhone(r.phone));

export const withoutPhone = (r: Row) => isIncluded(r) && !r.phone.trim() && !knownFamilyOf(r);

export type Family = { key: string; rows: Row[]; known: KnownFamily | null };

/** Rows of the same first phone, or joined by hand, are one family (AC-7), in file order. */
export function familiesOf(rows: readonly Row[]): Family[] {
  const byNumber = new Map(rows.map((r) => [r.number, r]));
  const ownKey = (r: Row) => {
    const phone = phoneOf(r);
    return phone ? `tel:${phone}` : `row:${r.number}`;
  };
  const keyOf = (r: Row): string => {
    const target = r.joined === null ? undefined : byNumber.get(r.joined);
    // The other row may have been left out since.
    return target && isIncluded(target) ? ownKey(target) : ownKey(r);
  };
  const families = new Map<string, Family>();
  for (const r of rows) {
    if (!isIncluded(r)) continue;
    const key = keyOf(r);
    const family = families.get(key) ?? { key, rows: [], known: null };
    family.rows.push(r);
    family.known ??= knownFamilyOf(r);
    families.set(key, family);
  }
  return [...families.values()];
}

/** Compared without the variants of alef, ya and ta marbuta, as the server does. */
const fold = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();

const fatherKey = (r: Row) =>
  r.father.trim() && r.lastName.trim() ? `${fold(r.lastName)}|${fold(r.father)}` : null;

/**
 * For the rows without a phone: another row with the same father's and family name. Proposed, never
 * applied alone: two fathers may have the same name.
 */
export function suggestionsFor(rows: readonly Row[]): Map<number, Row> {
  const candidates = new Map<string, Row>();
  for (const r of rows) {
    const key = fatherKey(r);
    if (!key || !isIncluded(r) || r.separated) continue;
    const current = candidates.get(key);
    // A row with a phone first: its family is sure.
    if (!current || (!phoneOf(current) && phoneOf(r))) candidates.set(key, r);
  }
  const out = new Map<number, Row>();
  for (const r of rows) {
    const key = fatherKey(r);
    const other = key ? candidates.get(key) : undefined;
    if (other && other.number !== r.number && withoutPhone(r) && r.joined === null && !r.separated)
      out.set(r.number, other);
  }
  return out;
}

const text = (value: string) => value.trim().replace(/\s+/g, ' ');

/** The request, and the row of each path so that a server error lands on its line. */
export function requestOf(
  draft: Draft,
  confirmOverCapacity: boolean,
): { body: StudentImportRequest; rowOf: (path: string) => number | null } {
  const families = familiesOf(draft.rows);
  const body: StudentImportRequest = {
    fileName: draft.fileName,
    placement: draft.levelId
      ? { offeredLevelId: draft.levelId, schoolClassId: draft.classId || null }
      : null,
    confirmOverCapacity,
    families: families.map(({ rows, known }) => {
      const head = rows.find((r) => phoneOf(r)) ?? rows[0];
      return {
        ...(known
          ? { existingFamilyId: known.id }
          : {
              guardian: {
                firstNameAr: text(head.father),
                lastNameAr: text(head.lastName),
                phone: phoneOf(head),
                secondPhone: head.separated ? null : normalizePhone(head.secondPhone),
              },
              addressText: text(rows.find((r) => r.address.trim())?.address ?? '') || null,
            }),
        students: rows.map((r) => ({
          firstNameAr: text(r.firstName),
          lastNameAr: text(r.lastName),
          gender: r.gender || null,
          birthDate: parseBirthDate(r.birthDate ?? ''),
          confirmDuplicate: r.duplicateOk,
        })),
      };
    }),
  };
  const rowOf = (path: string) => {
    const m = /^families\[(\d+)\](?:\.students\[(\d+)\])?/.exec(path);
    const rows = m ? families[Number(m[1])]?.rows : undefined;
    return rows ? (rows[Number(m![2] ?? 0)]?.number ?? null) : null;
  };
  return { body, rowOf };
}

/** Marks the rows of a `409 import.changed`: what is now a possible duplicate or a known phone. */
export function markChanged(
  rows: readonly Row[],
  fieldErrors: Record<string, string>,
  rowOf: (path: string) => number | null,
): Row[] {
  const duplicates = new Set<number>();
  for (const [path, code] of Object.entries(fieldErrors)) {
    const row = rowOf(path);
    if (row !== null && code === 'student.possibleDuplicate') duplicates.add(row);
  }
  return rows.map((r) =>
    duplicates.has(r.number) ? { ...r, duplicate: true, duplicateOk: false } : r,
  );
}
