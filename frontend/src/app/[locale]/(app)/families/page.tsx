import { unstable_rethrow } from 'next/navigation';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { FamilyList } from '@/features/students/components/FamilyList';
import { ListFilters } from '@/features/students/components/ListFilters';
import { familyListParams, listFamilies, requireStudentsAccess } from '@/features/students/data';
import { searchQuery } from '@/features/students/phone';
import type { FamilyPage } from '@/features/students/types';

/** Familles (design §3.2, AC-20): families visible to the caller (scope rule of ADR-0014 §1b). */
export default async function FamiliesPage({
  params,
  searchParams,
}: PageProps<'/[locale]/families'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const access = await requireStudentsAccess();
  const sp = await searchParams;
  const { q, page } = familyListParams(sp);
  const t = await getTranslations('students');
  let data: FamilyPage | null;
  try {
    data = await listFamilies(access.session, { q: q && searchQuery(q), page }, await getLocale());
  } catch (e) {
    unstable_rethrow(e);
    data = null;
  }
  return (
    <FamilyList
      data={data}
      q={q}
      canWrite={access.canWrite}
      done={sp.done === 'deleted' ? t('families.deleted') : null}
      focusKey={sp.done === 'deleted' ? 'deleted' : null}
      filters={<ListFilters kind="families" />}
    />
  );
}
