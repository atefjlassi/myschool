import { unstable_rethrow } from 'next/navigation';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { ListFilters } from '@/features/students/components/ListFilters';
import { StudentList, type StudentListState } from '@/features/students/components/StudentList';
import { listStudents, requireStudentsAccess, studentListParams } from '@/features/students/data';
import { establishmentName } from '@/features/students/names';
import { searchQuery } from '@/features/students/phone';

/**
 * Élèves (docs/design/ui-redesign, AC-17…AC-19c, AC-36): the caller's students, by tab, search and
 * filters kept in the URL (`status`, `q`, `establishment`, `age`, `gender`, `page`). Lists write no audit event (AC-32).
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
    const narrowed =
      listParams.q || listParams.establishment || listParams.age || listParams.gender;
    // First use (no student at all): the empty card replaces the tabs and filters.
    if (data.counts.all === 0 && !narrowed) state = { kind: 'firstUse' };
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
