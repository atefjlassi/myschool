import { getLocale, setRequestLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { recordPayment, spendCredit } from '@/features/payments/actions';
import { FamilyFinder } from '@/features/payments/components/FamilyFinder';
import { NewPaymentForm } from '@/features/payments/components/NewPaymentForm';
import { chosenEstablishment, getFamilyAccount, leads } from '@/features/payments/data';
import { requireStudentsAccess } from '@/features/students/data';
import { establishmentName } from '@/features/students/names';
import { todayInTunis } from '@/lib/dates';

/** Nouveau paiement (F-105 screen 2): find the family, then what it gives. */
export default async function NewPaymentPage({
  params,
  searchParams,
}: PageProps<'/[locale]/payments/new'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [access, sp, uiLocale] = await Promise.all([
    requireStudentsAccess(),
    searchParams,
    getLocale(),
  ]);
  const establishment = chosenEstablishment(access, sp.establishment);
  if (!establishment) return redirect({ href: '/payments', locale: uiLocale });
  const asked = typeof sp.family === 'string';
  const account = asked
    ? await getFamilyAccount(access.session, establishment.id, String(sp.family))
    : null;
  if (!account) {
    return (
      <FamilyFinder
        key={establishment.id}
        schools={access.establishments.map((e) => ({
          id: e.id,
          label: establishmentName(e, uiLocale),
        }))}
        schoolId={establishment.id}
        unknownFamily={asked}
      />
    );
  }
  return (
    <NewPaymentForm
      // Another family or school is another form, with another key (AC-13).
      key={`${establishment.id}/${account.family.id}`}
      tenantId={access.tenantId}
      account={access.suspended ? { ...account, allowedActions: [] } : account}
      today={todayInTunis()}
      isLead={leads(establishment)}
      canOpenTaxId={access.isOwner}
      actions={{ record: recordPayment, spendCredit }}
    />
  );
}
