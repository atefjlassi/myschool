import { getLocale, setRequestLocale } from 'next-intl/server';
import { addStudentsToClass } from '@/features/enrollment/actions';
import { ClassesFilters } from '@/features/enrollment/components/ClassesFilters';
import { ClassesView } from '@/features/enrollment/components/ClassesView';
import { getClassOverview, listYears } from '@/features/enrollment/data';
import { currentYear } from '@/features/setup/current-year';
import { WRITE_ROLES } from '@/features/students/access';
import { requireStudentsAccess } from '@/features/students/data';
import { establishmentName } from '@/features/students/names';
import { todayInTunis } from '@/lib/dates';

/**
 * Classes (F-103 AC-14): every reader of students. `?establishment=` and `?year=` choose the school
 * year; by default the first establishment of the caller and its current year.
 */
export default async function ClassesPage({
  params,
  searchParams,
}: PageProps<'/[locale]/classes'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const access = await requireStudentsAccess();
  const sp = await searchParams;
  const uiLocale = await getLocale();
  const establishment =
    access.establishments.find((e) => e.id === sp.establishment) ??
    access.establishments[0] ??
    null;
  const years = establishment ? await listYears(access.session, establishment.id) : [];
  const year = years.find((y) => y.id === sp.year) ?? currentYear(years, todayInTunis());
  const overview =
    establishment && year
      ? await getClassOverview(access.session, establishment.id, year.id)
      : null;
  const leads = establishment?.roles.some((r) => r === 'OWNER' || r === 'DIRECTOR') ?? false;
  return (
    <ClassesView
      tenantId={access.tenantId}
      establishmentId={establishment?.id ?? null}
      overview={overview}
      yearStart={year?.startDate ?? ''}
      manageHref={
        establishment && leads
          ? `/settings/establishments/${establishment.id}/classes${year ? `?year=${year.id}` : ''}`
          : null
      }
      canWrite={!access.suspended && !!establishment?.roles.some((r) => WRITE_ROLES.includes(r))}
      addStudents={addStudentsToClass}
      filters={
        establishment && (
          <ClassesFilters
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
