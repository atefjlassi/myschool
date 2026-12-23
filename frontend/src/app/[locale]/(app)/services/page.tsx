import { getLocale, setRequestLocale } from 'next-intl/server';
import { ClassesFilters } from '@/features/enrollment/components/ClassesFilters';
import { ServicesView } from '@/features/fees/components/ServicesView';
import { cancelSubscription, endSubscription, subscribe } from '@/features/fees/student-actions';
import { loadServicesPage } from '@/features/fees/student-data';
import { establishmentName } from '@/features/students/names';

const ACTIONS = { subscribe, end: endSubscription, cancel: cancelSubscription };

/** Subscribers of each service (F-104 AC-22): read by the four staff roles. */
export default async function ServicesPage({
  params,
  searchParams,
}: PageProps<'/[locale]/services'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const uiLocale = await getLocale();
  const { access, establishment, years, year, page } = await loadServicesPage(await searchParams);
  return (
    <ServicesView
      // Another service: no open dialog, search nor message of the previous one.
      key={`${establishment?.id}/${year?.id}/${page?.service?.id}`}
      tenantId={access.tenantId}
      planRef={
        establishment && year
          ? { establishmentId: establishment.id, academicYearId: year.id }
          : null
      }
      data={page}
      actions={ACTIONS}
      filters={
        establishment && (
          <ClassesFilters
            path="/services"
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
