import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { PageTitle } from '@/components/PageTitle';
import {
  cancelRefund,
  cancelPayment,
  clearCheques,
  clearMeans,
  depositCheques,
  payMonth,
  putBackMeans,
  recordPayment,
  rejectMeans,
  returnMeans,
  spendCredit,
  undoClick,
  undoDeposits,
} from '@/features/payments/actions';
import { Centered, LoadError } from '@/features/payments/components/bits';
import { CashDeskView } from '@/features/payments/components/CashDeskView';
import { PaymentsHeader } from '@/features/payments/components/PaymentsHeader';
import { PaymentsList } from '@/features/payments/components/PaymentsList';
import { leads, loadPaymentsPage } from '@/features/payments/data';
import { gridParams } from '@/features/payments/links';
import { ChequesView } from '@/features/payments/tracking/components/ChequesView';
import { GridView } from '@/features/payments/tracking/components/GridView';
import { LateFamiliesView } from '@/features/payments/tracking/components/LateFamiliesView';
import {
  GridTotalsLine,
  PlanNotActive,
  UnpricedNotice,
  YearPlanOff,
} from '@/features/payments/tracking/components/Totals';
import {
  getMoneyOverview,
  loadCheques,
  loadGrid,
  loadLate,
} from '@/features/payments/tracking/data';
import { chequeFilters, gridPlace, lateFilters } from '@/features/payments/tracking/filters';
import { InfoNote } from '@/features/students/components/bits';
import { pageHref } from '@/features/students/components/ListPager';
import { establishmentName } from '@/features/students/names';

const GRID_ACTIONS = {
  pay: payMonth,
  undo: undoClick,
  record: recordPayment,
  spendCredit,
  cancel: cancelPayment,
  deposit: depositCheques,
  undoDeposit: undoDeposits,
  clear: clearMeans,
  reject: rejectMeans,
  return: returnMeans,
  putBack: putBackMeans,
};
const CHEQUE_ACTIONS = {
  deposit: depositCheques,
  undoDeposit: undoDeposits,
  clear: clearCheques,
  reject: rejectMeans,
};

/**
 * Suivi par classe, Impayés, Chèques et traites (F-106), then Paiements, Annulés et remboursements and
 * Caisse du jour (F-105 screens 1 and 7): the four staff roles.
 */
export default async function PaymentsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/payments'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [uiLocale, t, tt, sp] = await Promise.all([
    getLocale(),
    getTranslations('payments'),
    getTranslations('tracking'),
    searchParams,
  ]);
  const page = await loadPaymentsPage(sp);
  const { access, establishment, tab, filters, day, today } = page;
  if (!establishment) {
    return (
      <div className="flex flex-col gap-6">
        <PageTitle>{t('title')}</PageTitle>
        <InfoNote>{t('noSchool')}</InfoNote>
      </div>
    );
  }
  const { session, tenantId, suspended } = access;
  const late = tab === 'late' ? lateFilters(sp) : null;
  const cheques = tab === 'cheques' ? chequeFilters(sp) : null;
  const [overview, table, lateData, chequeData] = await Promise.all([
    getMoneyOverview(session, establishment.id),
    tab === 'grid' ? loadGrid(session, establishment, gridPlace(sp)) : null,
    late && loadLate(session, establishment, late),
    cheques && loadCheques(session, establishment, cheques),
  ]);
  const canRecord = !suspended;
  const lead = leads(establishment);
  const cashes = lead || establishment.roles.includes('ACCOUNTANT');
  /** Late amounts are not known while no price is active (F-106 AC-35). */
  const planOff = overview?.charged === false;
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
        overview={overview}
      />
      {(table || lateData) &&
        (planOff ? (
          <PlanNotActive canOpen={lead} />
        ) : (
          <UnpricedNotice n={overview?.unpricedStudents ?? 0} canOpen={lead} />
        ))}
      {late && !planOff && overview?.yearCharged === false && <YearPlanOff canOpen={lead} />}
      {table && !planOff && (
        <>
          {table.totals && <GridTotalsLine totals={table.totals} />}
          {table.failed ? (
            <LoadError
              testId="grid-error"
              href={pageHref('/payments', gridParams(establishment.id, table.place), 0)}
            />
          ) : table.grid ? (
            <GridView
              key={establishment.id}
              tenantId={tenantId}
              establishmentId={establishment.id}
              place={table.place}
              grid={table.grid}
              years={table.years}
              levels={table.levels}
              today={today}
              readOnly={suspended}
              canChangeStatus={cashes}
              leads={lead}
              actions={GRID_ACTIONS}
            />
          ) : (
            <Centered
              title={tt('grid.noYear')}
              description={tt('grid.noYearBody')}
              testId="grid-no-year"
              className="border bg-card"
            />
          )}
        </>
      )}
      {late && lateData && !planOff && (
        <LateFamiliesView
          key={key}
          establishmentId={establishment.id}
          filters={late}
          data={lateData.families}
          totals={lateData.totals}
          overview={overview}
          levels={lateData.levels}
          canRecord={canRecord}
        />
      )}
      {cheques && chequeData && (
        <ChequesView
          key={`${key}/${cheques.group}`}
          tenantId={tenantId}
          establishmentId={establishment.id}
          school={{
            id: establishment.id,
            nameFr: establishment.nameFr,
            nameAr: establishment.nameAr,
          }}
          filters={cheques}
          data={chequeData.cheques}
          totals={chequeData.totals}
          overview={overview}
          today={today}
          canAct={cashes && !suspended}
          canRecord={canRecord}
          actions={CHEQUE_ACTIONS}
        />
      )}
      {tab === 'payments' && (
        <PaymentsList key={key} kind="payments" data={page.payments} {...list} />
      )}
      {tab === 'reversals' && (
        <PaymentsList
          key={key}
          kind="reversals"
          data={page.reversals}
          cancelling={lead && !suspended ? { tenantId, action: cancelRefund } : undefined}
          {...list}
        />
      )}
      {tab === 'desk' && (
        <CashDeskView establishmentId={establishment.id} desk={page.desk} day={day} today={today} />
      )}
    </div>
  );
}
