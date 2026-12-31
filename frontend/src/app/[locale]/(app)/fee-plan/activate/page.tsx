import { getLocale, setRequestLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { activatePlan, updateDates } from '@/features/fees/actions';
import {
  ActivationDone,
  ActivationRestricted,
  ActivationView,
} from '@/features/fees/components/ActivationView';
import { getActivationPreview, loadFeePlanPage, servicesFor } from '@/features/fees/data';
import { monthsOf, planHref } from '@/features/fees/plan';
import { establishmentName } from '@/features/students/names';
import { todayInTunis } from '@/lib/dates';

/** Check and activate the fee plan of a school year (F-104 AC-6, AC-7, AC-13). */
export default async function ActivateFeePlanPage({
  params,
  searchParams,
}: PageProps<'/[locale]/fee-plan/activate'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const uiLocale = await getLocale();
  const search = await searchParams;
  const { access, establishment, year, ref, plan, levels, canEdit } = await loadFeePlanPage(search);
  if (!ref || !plan || !year || plan.closed) {
    return redirect({ href: ref ? planHref(ref) : '/fee-plan', locale: uiLocale });
  }
  // Suspended: the plan is still read, nothing is activated.
  if (!canEdit && access.suspended && access.isLead) {
    return redirect({ href: planHref(ref), locale: uiLocale });
  }
  if (!canEdit) return <ActivationRestricted planRef={ref} />;
  const preview = plan.status === 'DRAFT' ? await getActivationPreview(access.session, ref) : null;
  if (!preview) {
    const done = typeof search.done === 'string' && /^\d{1,5}$/.test(search.done);
    return (
      <ActivationDone
        planRef={ref}
        students={done ? Number(search.done) : null}
        start={plan.billingStartMonth > monthsOf(year)[0] ? plan.billingStartMonth : null}
      />
    );
  }
  return (
    <ActivationView
      planRef={ref}
      plan={plan}
      preview={preview}
      levels={levels}
      services={await servicesFor(access.session, ref.establishmentId, true)}
      months={monthsOf(year)}
      today={todayInTunis()}
      subtitle={
        <>
          <span>{establishmentName(establishment, uiLocale)}</span>
          <bdi dir="ltr">{year.label}</bdi>
        </>
      }
      action={activatePlan}
      updateDates={updateDates}
    />
  );
}
