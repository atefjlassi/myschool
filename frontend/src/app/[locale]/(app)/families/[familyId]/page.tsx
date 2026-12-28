import { notFound, unstable_rethrow } from 'next/navigation';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { FamilyFeesCard } from '@/features/fees/components/FamilyFeesCard';
import { FamilyMoneySide } from '@/features/fees/components/FamilyMoneySide';
import { markStaff, unmarkStaff } from '@/features/fees/student-actions';
import { loadFamilyFees } from '@/features/fees/student-data';
import { recordRefund, spendCredit } from '@/features/payments/actions';
import { loadFamilyMoney } from '@/features/payments/data';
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
import { establishmentName } from '@/features/students/names';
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
  const uiLocale = await getLocale();
  const fees = await loadFamilyFees(access, family, uiLocale);
  // Also a school the children have left, where the family still has something (AC-2). Without the
  // balances, the schools of the children.
  const schools = fees?.fees.balances?.length
    ? fees.fees.balances.map((b) => ({ ...b.establishment, left: b.left }))
    : [
        ...new Map(
          family.children
            .filter((c) => c.inScope)
            .map((c) => [c.establishment.id, { ...c.establishment, left: null }]),
        ).values(),
      ];
  const money =
    fees && tab === 'file'
      ? await loadFamilyMoney(access, family.id, fees.fees.balances ?? [])
      : null;
  return (
    <FamilyDetailView
      tenantId={access.tenantId}
      family={family}
      showEstablishment={access.establishments.length >= 2}
      payTo={
        access.suspended
          ? []
          : schools.map((s) => ({ id: s.id, name: establishmentName(s, uiLocale), left: s.left }))
      }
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
      fees={
        tab === 'file' && (
          <FamilyFeesCard
            tenantId={access.tenantId}
            data={fees}
            money={
              money
                ? {
                    ...money,
                    actions: { spendCredit, refund: recordRefund },
                    readOnly: access.suspended,
                  }
                : undefined
            }
          />
        )
      }
      childrenInFees={!!fees && fees.fees.children.length > 0}
      aside={
        fees && (
          <FamilyMoneySide
            tenantId={access.tenantId}
            familyId={family.id}
            data={fees}
            money={money}
            actions={{ mark: markStaff, unmark: unmarkStaff }}
          />
        )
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
