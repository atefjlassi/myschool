import { getLocale, setRequestLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { saveOpeningBalances } from '@/features/opening-balances/actions';
import { FileWizard } from '@/features/opening-balances/components/FileWizard';
import { OpeningClosed, OpeningRestricted } from '@/features/opening-balances/components/parts';
import { loadOpeningBalances } from '@/features/opening-balances/data';

/** The same with an Excel file: download, fill in, check, save (F-110 AC-23 to AC-32). */
export default async function OpeningBalanceFilePage({
  params,
  searchParams,
}: PageProps<'/[locale]/fee-plan/opening-balances/file'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const uiLocale = await getLocale();
  const { access, establishment, manages, isOwner, list, year } = await loadOpeningBalances(
    await searchParams,
    false,
  );
  if (!establishment || !manages || !list) return <OpeningRestricted />;
  const planLink = `/fee-plan?establishment=${establishment.id}`;
  if (access.suspended) return redirect({ href: planLink, locale: uiLocale });
  if (!list.planActive || !list.firstMonth || !year) return <OpeningClosed planLink={planLink} />;
  return (
    <FileWizard
      key={establishment.id}
      tenantId={access.tenantId}
      establishmentId={establishment.id}
      academicYearId={year.id}
      yearStart={year.startDate.slice(0, 7)}
      firstMonth={list.firstMonth}
      classes={list.classes.flatMap((c) =>
        c.schoolClassId && c.name ? [{ id: c.schoolClassId, name: c.name }] : [],
      )}
      isOwner={isOwner}
      action={saveOpeningBalances}
    />
  );
}
