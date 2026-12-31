import { getLocale, setRequestLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { saveOpeningBalances } from '@/features/opening-balances/actions';
import { OpeningBalancesView } from '@/features/opening-balances/components/OpeningBalancesView';
import { OpeningClosed, OpeningRestricted } from '@/features/opening-balances/components/parts';
import { loadOpeningBalances } from '@/features/opening-balances/data';
import { establishmentName } from '@/features/students/names';

/** What students owed, or had paid ahead, before the first month billed (F-110). OWNER and DIRECTOR. */
export default async function OpeningBalancesPage({
  params,
  searchParams,
}: PageProps<'/[locale]/fee-plan/opening-balances'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const uiLocale = await getLocale();
  const { access, establishment, manages, list, classId, year } = await loadOpeningBalances(
    await searchParams,
    true,
  );
  if (!establishment || !manages || !list) return <OpeningRestricted />;
  const planLink = `/fee-plan?establishment=${establishment.id}`;
  // Suspended: the prices are still read, nothing is entered (AC-21).
  if (access.suspended) return redirect({ href: planLink, locale: uiLocale });
  if (!list.planActive || !year) return <OpeningClosed planLink={planLink} />;
  return (
    <OpeningBalancesView
      // Another class: nothing typed for the previous one.
      key={`${establishment.id}/${classId}`}
      tenantId={access.tenantId}
      establishmentId={establishment.id}
      school={establishmentName(establishment, uiLocale)}
      year={{ id: year.id, label: year.label }}
      classId={classId}
      list={list}
      action={saveOpeningBalances}
    />
  );
}
