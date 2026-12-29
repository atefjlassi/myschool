import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { FamilyList } from './components/FamilyList';
import { StudentList } from './components/StudentList';
import type { FamilyListParams, StudentListParams } from './list-params';
import type { FamilyListItem, FamilyPage, StudentListItem, StudentPage } from './types';

vi.mock('@/i18n/navigation', () => ({
  Link: (props: React.ComponentProps<'a'> & { prefetch?: boolean; scroll?: boolean }) => {
    const anchor = { ...props };
    delete anchor.prefetch;
    delete anchor.scroll;
    return <a {...anchor} />;
  },
  useRouter: () => ({ push: vi.fn() }),
}));

const E1 = { id: 'e1', nameFr: 'École Ariana', nameAr: 'ابتدائية أريانة' };
const GUARDIAN = {
  lastNameFr: 'Ben Salah',
  firstNameFr: 'Mohamed',
  lastNameAr: 'بن صالح',
  firstNameAr: 'محمد',
};

const student = (over: Partial<StudentListItem> = {}): StudentListItem => ({
  id: 's1',
  matricule: '00132',
  familyId: 'f1',
  lastNameFr: 'Ben Salah',
  firstNameFr: 'Yassine',
  lastNameAr: 'بن صالح',
  firstNameAr: 'ياسين',
  status: 'ACTIVE',
  establishment: E1,
  age: 12,
  createdAt: '2026-12-22T09:00:00Z',
  primaryGuardian: GUARDIAN,
  primaryGuardianPhone: '+21622456781',
  documentGaps: [],
  ...over,
});

const studentPage = (content: StudentListItem[], over: Partial<StudentPage> = {}): StudentPage => ({
  content,
  page: { number: 0, size: 25, totalElements: content.length, totalPages: content.length ? 1 : 0 },
  counts: { active: 132, incomplete: 7, archived: 8, all: 140, withoutClass: 3 },
  ...over,
});

function renderStudents(
  data: StudentPage,
  params: Partial<StudentListParams> = {},
  locale: 'fr' | 'ar' = 'fr',
) {
  return renderWithIntl(
    <StudentList
      state={{ kind: 'filled', data }}
      params={{ tab: 'ACTIVE', page: 0, ...params }}
      filters={null}
      showEstablishment
      canWrite
      isOwner={false}
    />,
    locale,
  );
}

describe('StudentList (AC-19a…AC-19c)', () => {
  it('Familles is a button next to the title, and each row links to its family (IMP-007)', () => {
    const page = studentPage([student()]);
    const { unmount } = renderWithIntl(
      <StudentList
        state={{ kind: 'filled', data: page }}
        params={{ tab: 'ACTIVE', page: 0 }}
        filters={null}
        showEstablishment={false}
        canWrite
        isOwner={false}
        incompleteFamilies={6}
      />,
      'fr',
    );
    expect(screen.getByTestId('students-families')).toHaveAttribute('href', '/families');
    expect(screen.getByTestId('families-incomplete')).toHaveTextContent('6 à compléter');
    const link = within(screen.getByTestId('student-family')).getByRole('link');
    expect(link).toHaveTextContent('Famille Ben Salah');
    expect(link).toHaveAttribute('href', '/families/f1');
    unmount();
    renderStudents(page);
    expect(screen.queryByTestId('families-incomplete')).toBeNull();
  });

  it.each(['fr', 'ar'] as const)('tabs show their totals; the current one is marked (%s)', (l) => {
    renderStudents(studentPage([student()]), { tab: 'INCOMPLETE' }, l);
    expect(screen.getByTestId('tab-ACTIVE-count')).toHaveTextContent('132');
    expect(screen.getByTestId('tab-INCOMPLETE-count')).toHaveTextContent('7');
    expect(screen.getByTestId('tab-ARCHIVED-count')).toHaveTextContent('8');
    expect(screen.getByTestId('tab-ALL-count')).toHaveTextContent('140');
    expect(screen.getByTestId('tab-INCOMPLETE')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('tab-ACTIVE')).not.toHaveAttribute('aria-current');
    expect(screen.getByTestId('tab-INCOMPLETE')).toHaveTextContent(
      l === 'fr' ? 'À compléter' : 'للإكمال',
    );
  });

  it('a tab keeps the search and filters and drops the page', () => {
    renderStudents(studentPage([student()]), {
      q: 'ben',
      establishment: 'e1',
      age: '12-14',
      gender: 'MALE',
      page: 2,
    });
    expect(screen.getByTestId('tab-ARCHIVED')).toHaveAttribute(
      'href',
      '/students?q=ben&status=ARCHIVED&establishment=e1&age=12-14&gender=MALE',
    );
    expect(screen.getByTestId('tab-ACTIVE')).toHaveAttribute(
      'href',
      '/students?q=ben&establishment=e1&age=12-14&gender=MALE',
    );
  });

  it('a row shows the age, the guardian and each missing item', () => {
    renderStudents(
      studentPage([
        student({ age: null, documentGaps: ['BIRTH_DATE', 'GENDER'] }),
        student({ id: 's2', age: 0 }),
      ]),
    );
    const [first, second] = screen.getAllByTestId('student-row');
    expect(within(first).getByTestId('student-age')).toHaveTextContent('—');
    expect(within(first).getByTestId('badge-incomplete')).toHaveTextContent(
      'Date de naissance manquante',
    );
    expect(within(first).getByTestId('badge-incomplete')).toHaveTextContent('Sexe non renseigné');
    expect(within(first).getByTestId('student-guardian')).toHaveTextContent('Mohamed Ben Salah');
    expect(within(first).getByTestId('student-guardian').querySelector('a')).toHaveAttribute(
      'href',
      'tel:+21622456781',
    );
    expect(within(second).getByTestId('student-age')).toHaveTextContent('Moins d’un an');
    expect(within(second).queryByTestId('badge-incomplete')).not.toBeInTheDocument();
  });

  it('no result: proposes the archived students only when some match', () => {
    const counts = { active: 0, incomplete: 0, archived: 1, all: 1, withoutClass: 0 };
    const { unmount } = renderStudents(studentPage([], { counts }), { q: 'Slimane' });
    expect(screen.getByTestId('search-archived')).toHaveAttribute(
      'href',
      '/students?q=Slimane&status=ALL',
    );
    expect(screen.getByTestId('clear-search')).toHaveAttribute('href', '/students');
    unmount();
    renderStudents(studentPage([], { counts: { ...counts, archived: 0, all: 0 } }), { q: 'Zz' });
    expect(screen.queryByTestId('search-archived')).not.toBeInTheDocument();
  });

  it.each(['fr', 'ar'] as const)('school not set up yet: says so, not "read only" (%s)', (l) => {
    const props = { params: { tab: 'ACTIVE' as const, page: 0 }, filters: null, isOwner: false };
    const list = (awaitingSetup: boolean) => (
      <StudentList
        {...props}
        state={{ kind: 'firstUse' }}
        showEstablishment={false}
        canWrite={false}
        awaitingSetup={awaitingSetup}
      />
    );
    const { unmount } = renderWithIntl(list(true), l);
    expect(screen.getByTestId('students-empty')).toHaveTextContent(
      l === 'fr' ? 'dès que votre école sera configurée' : 'حالما يكتمل إعداد مدرستك',
    );
    expect(screen.queryByTestId('badge-read-only')).not.toBeInTheDocument();
    unmount();
    renderWithIntl(list(false), l);
    expect(screen.getByTestId('badge-read-only')).toBeInTheDocument();
  });

  it('AR: the range keeps its order inside the Arabic sentence', () => {
    renderStudents(studentPage([student()]), {}, 'ar');
    const range = screen.getByTestId('pager-range');
    expect(range).toHaveTextContent('1–1 من 1');
    expect(range.querySelector('bdi')).toHaveTextContent('1–1');
    expect(range.querySelector('bdi')).toHaveAttribute('dir', 'ltr');
  });

  it('nothing to complete is good news, not "no result"', () => {
    renderStudents(studentPage([]), { tab: 'INCOMPLETE' });
    expect(screen.getByTestId('students-no-result')).toHaveTextContent('Rien à compléter');
  });

  it('a failed load keeps the tabs, without totals', () => {
    renderWithIntl(
      <StudentList
        state={{ kind: 'error' }}
        params={{ tab: 'ACTIVE', page: 0 }}
        filters={null}
        showEstablishment={false}
        canWrite={false}
        isOwner={false}
      />,
    );
    expect(screen.getByTestId('students-error')).toBeInTheDocument();
    expect(screen.getByTestId('tab-ARCHIVED')).toBeInTheDocument();
    expect(screen.queryByTestId('tab-ARCHIVED-count')).not.toBeInTheDocument();
  });
});

const family = (over: Partial<FamilyListItem> = {}): FamilyListItem => ({
  id: 'f1',
  primaryGuardian: { ...GUARDIAN, relationship: 'FATHER', phone: '+21622456781' },
  activeStudentCount: 2,
  studentCount: 2,
  activeStudents: [
    {
      id: 's1',
      lastNameFr: 'Ben Salah',
      firstNameFr: 'Yassine',
      lastNameAr: 'بن صالح',
      firstNameAr: 'ياسين',
      establishment: E1,
    },
    { id: 's2', lastNameFr: 'Ben Salah', firstNameFr: 'Meriem', establishment: E1 },
  ],
  guardianGaps: [],
  ...over,
});

function renderFamilies(
  content: FamilyListItem[] | null,
  params: Partial<FamilyListParams> = {},
  counts: FamilyPage['counts'] = {
    withActiveStudents: 96,
    incomplete: 4,
    withoutActiveStudent: 5,
  },
  locale: 'fr' | 'ar' = 'fr',
) {
  return renderWithIntl(
    <FamilyList
      data={
        content && {
          content,
          counts,
          page: { number: 0, size: 25, totalElements: content.length, totalPages: 1 },
        }
      }
      params={{ tab: 'WITH_ACTIVE_STUDENTS', page: 0, ...params }}
      filters={null}
      canWrite
    />,
    locale,
  );
}

describe('FamilyList (AC-20a, AC-20b)', () => {
  it('tabs with totals; a row names the children, links them and calls the guardian', () => {
    renderFamilies([family()], { q: 'ben' });
    expect(screen.getByTestId('tab-WITH_ACTIVE_STUDENTS-count')).toHaveTextContent('96');
    expect(screen.getByTestId('tab-INCOMPLETE')).toHaveAttribute(
      'href',
      '/families?q=ben&filter=INCOMPLETE',
    );
    const cell = screen.getByTestId('family-children');
    expect(
      within(cell)
        .getAllByTestId('family-child')
        .map((a) => a.textContent),
    ).toEqual(['Yassine', 'Meriem']);
    expect(within(cell).getAllByTestId('family-child')[0]).toHaveAttribute('href', '/students/s1');
    expect(screen.getByTestId('family-row')).toHaveTextContent('عائلة بن صالح');
    expect(screen.getAllByRole('link', { name: /Appeler/ })[0]).toHaveAttribute(
      'href',
      'tel:+21622456781',
    );
  });

  it('AR: Arabic first names, French one when the Arabic is missing', () => {
    renderFamilies([family()], {}, undefined, 'ar');
    const children = within(screen.getByTestId('family-children')).getAllByTestId('family-child');
    expect(children.map((a) => a.textContent)).toEqual(['ياسين', 'Meriem']);
    expect(screen.getByTestId('family-name')).toHaveTextContent('عائلة بن صالح');
  });

  it('children of another establishment are counted, never named (AC-28)', () => {
    renderFamilies([family({ activeStudentCount: 3, studentCount: 3 })]);
    expect(
      within(screen.getByTestId('family-children')).getByTestId('family-elsewhere'),
    ).toHaveTextContent('+ 1 dans un autre établissement');
  });

  it('a guardian without an Arabic name is flagged instead of the Arabic family name', () => {
    renderFamilies([
      family({
        primaryGuardian: {
          lastNameFr: 'Karoui',
          firstNameFr: 'Walid',
          relationship: 'FATHER',
          phone: '+21626340118',
        },
        guardianGaps: ['NAME_AR'],
      }),
    ]);
    expect(screen.getByTestId('badge-incomplete')).toHaveTextContent('Nom arabe manquant');
    expect(screen.getByTestId('family-row')).not.toHaveTextContent('عائلة');
  });

  it('empty states: first use, empty tab, no result with a way to the inactive families', () => {
    const none = { withActiveStudents: 0, incomplete: 0, withoutActiveStudent: 0 };
    let view = renderFamilies([], {}, none);
    expect(screen.getByTestId('families-empty')).toBeInTheDocument();
    view.unmount();
    view = renderFamilies([], { tab: 'INCOMPLETE' });
    expect(screen.getByTestId('families-no-result')).toHaveTextContent(
      'Les noms de tous les tuteurs sont complets.',
    );
    view.unmount();
    renderFamilies([], { q: 'Slimane' }, { ...none, withoutActiveStudent: 1 });
    expect(screen.getByTestId('search-inactive')).toHaveAttribute(
      'href',
      '/families?q=Slimane&filter=WITHOUT_ACTIVE_STUDENT',
    );
  });
});
