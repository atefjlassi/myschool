import { unstable_rethrow } from 'next/navigation';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { ListFilters } from '@/features/students/components/ListFilters';
import { StudentList, type StudentListState } from '@/features/students/components/StudentList';
import {
  listFamilies,
  listStudents,
  requireStudentsAccess,
  type StudentsAccess,
  studentListParams,
} from '@/features/students/data';
import { currentClassOverview } from '@/features/enrollment/data';
import { catalogLevelOptions } from '@/features/enrollment/places';
import { label } from '@/features/setup/catalog-label';
import type { StudentListParams } from '@/features/students/list-params';
import { establishmentName } from '@/features/students/names';
import { searchQuery } from '@/features/students/phone';

/**
 * Élèves (docs/design/ui-redesign, AC-17…AC-19c, AC-36): the caller's students, by tab, search and
 * filters kept in the URL (`status`, `q`, `establishment`, `level`, `class`, `age`, `gender`, `page`). Lists write no audit event (AC-32).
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
  const classFilters = loadClassFilters(access, listParams, uiLocale);
  const incompleteFamilies = countIncompleteFamilies(access, uiLocale);

  let state: StudentListState;
  try {
    const data = await listStudents(
      access.session,
      { ...listParams, q: listParams.q && searchQuery(listParams.q) },
      uiLocale,
    );
    state = { kind: 'filled', data };
    const narrowed =
      listParams.q ||
      listParams.establishment ||
      listParams.level ||
      listParams.schoolClass ||
      listParams.age ||
      listParams.gender;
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
      awaitingSetup={access.awaitingSetup}
      isOwner={access.isOwner}
      incompleteFamilies={await incompleteFamilies}
      done={sp.done === 'deleted' ? t('list.deleted') : null}
      focusKey={sp.done === 'deleted' ? 'deleted' : null}
      filters={
        <ListFilters
          kind="students"
          establishments={access.establishments.map((e) => ({
            id: e.id,
            label: establishmentName(e, uiLocale),
          }))}
          {...await classFilters}
        />
      }
    />
  );
}

/** Number on the "Familles" button; the button works without it. */
async function countIncompleteFamilies(access: StudentsAccess, locale: string) {
  try {
    return (await listFamilies(access.session, { page: 0, size: 1 }, locale)).counts.incomplete;
  } catch (e) {
    unstable_rethrow(e);
    console.error('Failed to count the families to complete', e instanceof Error ? e.message : e);
    return 0;
  }
}

/**
 * Options of the "Niveau" and "Classe" filters: the current year of the chosen establishment, or of
 * all of them (then a class shows its establishment). Without them the list still works.
 */
async function loadClassFilters(access: StudentsAccess, params: StudentListParams, locale: string) {
  const inView = access.establishments.filter(
    (e) => !params.establishment || e.id === params.establishment,
  );
  try {
    const overviews = await Promise.all(
      inView.map(async (e) => ({
        name: establishmentName(e, locale),
        levels: (await currentClassOverview(access.session, e.id))?.levels ?? [],
      })),
    );
    const all = overviews.flatMap((o) => o.levels.map((l) => ({ ...l, establishment: o.name })));
    return {
      levels: catalogLevelOptions(
        all.map((l) => ({ catalogLevelId: l.level.catalogLevelId, label: label(l.level, locale) })),
      ),
      classes: all
        .filter((l) => !params.level || l.level.catalogLevelId === params.level)
        .flatMap((l) =>
          l.classes.map((c) => ({
            value: c.id,
            label: `\u2066${c.name}\u2069${inView.length > 1 ? ` · ${l.establishment}` : ''}`,
          })),
        ),
    };
  } catch (e) {
    unstable_rethrow(e);
    console.error('Failed to load the class filters', e instanceof Error ? e.message : e);
    return {};
  }
}
