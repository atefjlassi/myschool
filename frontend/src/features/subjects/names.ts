import type { SubjectNames } from './types';

/** Both names are always there (AC-5). */
export const subjectName = (names: SubjectNames, locale: string): string =>
  locale === 'ar' ? names.nameAr : names.nameFr;

export const otherSubjectName = (names: SubjectNames, locale: string) =>
  locale === 'ar'
    ? { text: names.nameFr, lang: 'fr', dir: 'ltr' as const }
    : { text: names.nameAr, lang: 'ar', dir: 'rtl' as const };

/** For the search in the list of the school; the server decides what is the same name. */
export function foldName(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\p{M}\u0640]/gu, '')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export const ARABIC_LETTER = /\p{Script=Arabic}/u;
