import { unstable_rethrow } from 'next/navigation';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { FamilyList } from '@/features/students/components/FamilyList';
import { ListFilters } from '@/features/students/components/ListFilters';
import { familyListParams, listFamilies, requireStudentsAccess } from '@/features/students/data';
import { establishmentName } from '@/features/students/names';
import { searchQuery } from '@/features/students/phone';
import type { FamilyPage } from '@/features/students/types';

/** Familles (docs/design/ui-redesign, AC-20…AC-20b): families visible to the caller (scope rule of ADR-0014 §1b). */
export default async function FamiliesPage({
  params,
  searchParams,
}: PageProps<'/[locale]/families'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const access = await requireStudentsAccess();
  const sp = await searchParams;
  const listParams = familyListParams(sp);
  const t = await getTranslations('students');
  const uiLocale = await getLocale();
  let data: FamilyPage | null;
  try {
    data = await listFamilies(
      access.session,
      { ...listParams, q: listParams.q && searchQuery(listParams.q) },
      uiLocale,
    );
  } catch (e) {
    unstable_rethrow(e);
    data = null;
  }
  return (
    <FamilyList
      data={data}
      params={listParams}
      canWrite={access.canWrite}
      awaitingSetup={access.awaitingSetup}
      done={sp.done === 'deleted' ? t('families.deleted') : null}
      focusKey={sp.done === 'deleted' ? 'deleted' : null}
      filters={
        <ListFilters
          kind="families"
          establishments={access.establishments.map((e) => ({
            id: e.id,
            label: establishmentName(e, uiLocale),
          }))}
        />
      }
    />
  );
}
