import { unstable_rethrow } from 'next/navigation';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { ListFilters } from '@/features/students/components/ListFilters';
import { StudentList, type StudentListState } from '@/features/students/components/StudentList';
import { listStudents, requireStudentsAccess, studentListParams } from '@/features/students/data';
import { establishmentName } from '@/features/students/names';
import { searchQuery } from '@/features/students/phone';

/**
 * Élèves (design §3.1, AC-17…AC-19, AC-36): the caller's students, searchable and filtered by
 * the URL (`q`, `status`, `establishment`, `page`). Lists write no audit event (AC-32).
 */
export default async function StudentsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/students'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const access = await requireStudentsAccess();
  const sp = await searchParams;
  const listParams = studentListParams(sp);
  const t = await getTranslations('students');
  const uiLocale = await getLocale();

  let state: StudentListState;
  try {
    const data = await listStudents(
      access.session,
      { ...listParams, q: listParams.q && searchQuery(listParams.q) },
      uiLocale,
    );
    state = { kind: 'filled', data };
    if (data.page.totalElements === 0 && !listParams.q) {
      // First use (no student at all, whatever the filters): the empty card replaces the filters.
      const all =
        listParams.status === 'ALL' && !listParams.establishment
          ? data
          : await listStudents(access.session, { status: 'ALL', page: 0 }, uiLocale);
      if (all.page.totalElements === 0) state = { kind: 'firstUse' };
    }
  } catch (e) {
    unstable_rethrow(e);
    state = { kind: 'error' };
  }

  const showEstablishment = access.establishments.length >= 2;
  return (
    <StudentList
      state={state}
      params={listParams}
      showEstablishment={showEstablishment}
      canWrite={access.canWrite}
      isOwner={access.isOwner}
      done={sp.done === 'deleted' ? t('list.deleted') : null}
      focusKey={sp.done === 'deleted' ? 'deleted' : null}
      filters={
        <ListFilters
          kind="students"
          establishments={access.establishments.map((e) => ({
            id: e.id,
            label: establishmentName(e, uiLocale),
          }))}
        />
      }
    />
  );
}
