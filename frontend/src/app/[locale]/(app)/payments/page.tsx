import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { PageTitle } from '@/components/PageTitle';
import { CashDeskView } from '@/features/payments/components/CashDeskView';
import { PaymentsHeader } from '@/features/payments/components/PaymentsHeader';
import { PaymentsList } from '@/features/payments/components/PaymentsList';
import { loadPaymentsPage } from '@/features/payments/data';
import { InfoNote } from '@/features/students/components/bits';
import { establishmentName } from '@/features/students/names';

/** Paiements, Annulés et remboursements, Caisse du jour (F-105 screens 1 and 7): the four staff roles. */
export default async function PaymentsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/payments'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [uiLocale, t, page] = await Promise.all([
    getLocale(),
    getTranslations('payments'),
    searchParams.then(loadPaymentsPage),
  ]);
  const { access, establishment, tab, filters, day, today } = page;
  if (!establishment) {
    return (
      <div className="flex flex-col gap-6">
        <PageTitle>{t('title')}</PageTitle>
        <InfoNote>{t('noSchool')}</InfoNote>
      </div>
    );
  }
  const canRecord = !access.suspended;
  // Another school: no search text of the one before.
  const key = `${establishment.id}/${tab}`;
  const list = { establishmentId: establishment.id, filters, canRecord };
  return (
    <div className="flex flex-col gap-6" data-testid="payments-page">
      <PaymentsHeader
        tab={tab}
        schools={access.establishments.map((e) => ({
          id: e.id,
          label: establishmentName(e, uiLocale),
        }))}
        schoolId={establishment.id}
        canRecord={canRecord}
      />
      {tab === 'payments' && (
        <PaymentsList key={key} kind="payments" data={page.payments} {...list} />
      )}
      {tab === 'reversals' && (
        <PaymentsList key={key} kind="reversals" data={page.reversals} {...list} />
      )}
      {tab === 'desk' && (
        <CashDeskView establishmentId={establishment.id} desk={page.desk} day={day} today={today} />
      )}
    </div>
  );
}
