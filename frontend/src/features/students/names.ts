import type { PersonNames } from './types';

/**
 * Name display (design §3 "Name display", Q10, AC-19). Lists show "Nom Prénom" (sorted by last
 * name), titles the natural order "Prénom Nom". When the UI language's script is missing, the
 * other script is shown and flagged (`fallback`), so the caller renders the "en arabe" tag.
 */
export type Script = 'fr' | 'ar';

export type DisplayName = {
  text: string;
  /** Script of `text` (for `lang` / `dir`). */
  script: Script;
  /** The UI language's script was missing. */
  fallback: boolean;
};

function pair(n: PersonNames, script: Script): [string, string] | null {
  const last = script === 'fr' ? n.lastNameFr : n.lastNameAr;
  const first = script === 'fr' ? n.firstNameFr : n.firstNameAr;
  if (!last && !first) return null;
  return [last ?? '', first ?? ''];
}

function join(parts: [string, string], order: 'list' | 'natural'): string {
  const [last, first] = parts;
  return (order === 'list' ? [last, first] : [first, last]).filter(Boolean).join(' ');
}

/** The name in the UI language's script, else the other one (flagged). */
export function displayName(
  n: PersonNames,
  locale: string,
  order: 'list' | 'natural' = 'list',
): DisplayName {
  const primary: Script = locale === 'ar' ? 'ar' : 'fr';
  const other: Script = primary === 'ar' ? 'fr' : 'ar';
  const main = pair(n, primary);
  if (main) return { text: join(main, order), script: primary, fallback: false };
  const alt = pair(n, other);
  return { text: alt ? join(alt, order) : '', script: other, fallback: !!alt };
}

/** The name in the other script (second line), or `null` when it is missing or already shown. */
export function otherName(
  n: PersonNames,
  locale: string,
  order: 'list' | 'natural' = 'list',
): DisplayName | null {
  const shown = displayName(n, locale, order);
  if (shown.fallback) return null;
  const other: Script = shown.script === 'ar' ? 'fr' : 'ar';
  const parts = pair(n, other);
  return parts ? { text: join(parts, order), script: other, fallback: false } : null;
}

/** Shown in a disc beside the name: "YB", or the first letter in Arabic, whose letters do not stand alone. */
export function initials(n: PersonNames, locale: string): string {
  const { text, script } = displayName(n, locale, 'natural');
  const letters = text.split(/\s+/).map((word) => [...word][0] ?? '');
  if (script === 'ar') return letters[0];
  return (letters.length > 1 ? letters[0] + letters.at(-1) : letters[0]).toUpperCase();
}

/** "Famille {X}": the primary guardian's last name in the UI language (else the other script). */
export function familyLastName(primary: PersonNames | null | undefined, locale: string): string {
  if (!primary) return '';
  const ar = locale === 'ar';
  return (
    (ar ? primary.lastNameAr : primary.lastNameFr) ??
    (ar ? primary.lastNameFr : primary.lastNameAr) ??
    ''
  );
}

/** `lang` + `dir` of a name span (AC-35: each script keeps its direction). */
export const scriptAttrs = (script: Script) =>
  script === 'ar' ? ({ lang: 'ar', dir: 'rtl' } as const) : ({ lang: 'fr', dir: 'ltr' } as const);

/** Document gaps of a person typed in a form (live warning, AC-6). */
export function nameGaps(n: PersonNames): Array<'NAME_FR' | 'NAME_AR'> {
  const gaps: Array<'NAME_FR' | 'NAME_AR'> = [];
  const any = n.lastNameFr || n.firstNameFr || n.lastNameAr || n.firstNameAr;
  if (!any) return gaps;
  if (!n.lastNameFr?.trim() || !n.firstNameFr?.trim()) gaps.push('NAME_FR');
  if (!n.lastNameAr?.trim() || !n.firstNameAr?.trim()) gaps.push('NAME_AR');
  return gaps;
}

/** Establishment name in the UI language (Arabic falls back to French). */
export function establishmentName(
  e: { nameFr: string; nameAr?: string | null } | null | undefined,
  locale: string,
): string {
  if (!e) return '';
  return locale === 'ar' && e.nameAr ? e.nameAr : e.nameFr;
}
