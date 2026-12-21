import { notFound, unstable_rethrow } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  addGuardian,
  deleteFamily,
  removeGuardian,
  setPrimaryGuardian,
  updateFamilyAddress,
  updateGuardian,
} from '@/features/students/actions';
import { FamilyDetailView } from '@/features/students/components/FamilyDetailView';
import { HistoryTable } from '@/features/students/components/HistoryTable';
import { pageHref } from '@/features/students/components/ListPager';
import { getFamily, listFamilyHistory, requireStudentsAccess } from '@/features/students/data';
import type { HistoryEventPage } from '@/features/students/types';

/**
 * Fiche famille (design §3.7): one `getFamily` per render (writes `family.viewed`, AC-32).
 * A family without a child in scope is "Famille introuvable" (404).
 */
export default async function FamilyPage({
  params,
  searchParams,
}: PageProps<'/[locale]/families/[familyId]'>) {
  const { locale, familyId } = await params;
  setRequestLocale(locale);
  const access = await requireStudentsAccess();
  const family = await getFamily(familyId);
  if (!family) notFound();
  const sp = await searchParams;
  const t = await getTranslations('students');
  const tab =
    sp.tab === 'history' && family.allowedActions.includes('VIEW_HISTORY') ? 'history' : 'file';
  let history: HistoryEventPage | null = null;
  if (tab === 'history') {
    try {
      history = await listFamilyHistory(family.id, Math.max(0, Number(sp.page ?? 0) || 0));
    } catch (e) {
      unstable_rethrow(e);
    }
  }
  return (
    <FamilyDetailView
      tenantId={access.tenantId}
      family={family}
      showEstablishment={access.establishments.length >= 2}
      done={sp.done === 'saved' ? t('fam.saved') : null}
      tab={tab}
      history={
        tab === 'history' ? (
          <HistoryTable
            data={history}
            hrefFor={(n) => pageHref(`/families/${family.id}`, { tab: 'history' }, n)}
          />
        ) : undefined
      }
      actions={{
        updateAddress: updateFamilyAddress,
        addGuardian,
        updateGuardian,
        setPrimary: setPrimaryGuardian,
        removeGuardian,
        remove: deleteFamily,
      }}
    />
  );
}
