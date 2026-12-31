import { displayName } from '@/features/students/names';
import type { MyPupil } from './types';

/** AC-13: by last name then first name, in the language of the page. */
export function sortPupils(pupils: readonly MyPupil[], locale: string): MyPupil[] {
  const { compare } = new Intl.Collator(locale);
  const key = (pupil: MyPupil) => displayName(pupil.names, locale).text;
  return [...pupils].sort(
    (a, b) => compare(key(a), key(b)) || a.matricule.localeCompare(b.matricule),
  );
}
