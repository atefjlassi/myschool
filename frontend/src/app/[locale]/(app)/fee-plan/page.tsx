import { getLocale, setRequestLocale } from 'next-intl/server';
import { ClassesFilters } from '@/features/enrollment/components/ClassesFilters';
import {
  createPlan,
  deleteFee,
  previewChange,
  saveFee,
  saveRules,
  stopFee,
  updateDates,
} from '@/features/fees/actions';
import { FeePlanView } from '@/features/fees/components/FeePlanView';
import { copySources, loadFeePlanPage, servicesFor } from '@/features/fees/data';
import { monthsOf } from '@/features/fees/plan';
import { establishmentName } from '@/features/students/names';

const ACTIONS = {
  create: createPlan,
  updateDates,
  saveFee,
  deleteFee,
  stopFee,
  saveRules,
  preview: previewChange,
};

/** Fee plan of a school year (F-104): read by the four staff roles, changed by OWNER and DIRECTOR. */
export default async function FeePlanPage({
  params,
  searchParams,
}: PageProps<'/[locale]/fee-plan'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const uiLocale = await getLocale();
  const { access, establishment, years, year, ref, plan, levels, canEdit } = await loadFeePlanPage(
    await searchParams,
  );
  const [services, sources] = await Promise.all([
    ref ? servicesFor(access.session, ref.establishmentId, canEdit && !!plan) : [],
    ref && !plan && canEdit ? copySources(ref, uiLocale) : [],
  ]);
  return (
    <FeePlanView
      // Another plan: no open dialog nor message of the previous one.
      key={`${ref?.establishmentId}/${ref?.academicYearId}`}
      planRef={ref}
      plan={plan}
      levels={levels}
      months={year ? monthsOf(year) : []}
      terms={year?.terms ?? []}
      services={services}
      copySources={sources}
      canEdit={canEdit}
      actions={ACTIONS}
      filters={
        establishment && (
          <ClassesFilters
            path="/fee-plan"
            establishments={access.establishments.map((e) => ({
              id: e.id,
              label: establishmentName(e, uiLocale),
            }))}
            establishmentId={establishment.id}
            years={years.map((y) => ({ id: y.id, label: y.label }))}
            yearId={year?.id}
          />
        )
      }
    />
  );
}
