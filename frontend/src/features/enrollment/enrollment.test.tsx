import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { choose } from '../../../test/choose';
import { renderWithIntl } from '../../../test/intl';
import { AddStudentsDialog } from './components/AddStudentsDialog';
import { ClassesView } from './components/ClassesView';
import { EnrollmentsCard } from './components/EnrollmentsCard';
import type {
  Candidate,
  CandidatePage,
  ClassOverview,
  Enrollment,
  EnrollmentList,
  PlacementData,
} from './types';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => nav,
  Link: (props: React.ComponentProps<'a'> & { prefetch?: boolean }) => {
    const anchor = { ...props };
    delete anchor.prefetch;
    return <a {...anchor} />;
  },
}));

const level7 = {
  id: 'l7',
  catalogLevelId: 'k7',
  labelFr: '7ème année de base',
  labelAr: 'السنة السابعة أساسي',
  shortCode: '7B',
};
const level8 = { ...level7, id: 'l8', labelFr: '8ème année de base', shortCode: '8B' };
const klass = (name: string, studentCount: number, capacity: number | null = 30) => ({
  id: name,
  name,
  studentCount,
  capacity,
  girlCount: 0,
  boyCount: 0,
});
const OVERVIEW: ClassOverview = {
  academicYearId: 'y1',
  academicYearLabel: '2026-2027',
  open: true,
  levels: [
    {
      level: level7,
      classes: [klass('7B1', 30), klass('7B2', 24), klass('7B3', 31), klass('7B4', 22, null)],
      withoutClassCount: 5,
    },
    { level: level8, classes: [klass('8B1', 28)], withoutClassCount: 0 },
  ],
};
const YEAR = { id: 'y1', label: '2026-2027', startDate: '2020-09-15', endDate: '2099-06-30' };
const NEXT = { id: 'y2', label: '2099-2100', startDate: '2099-09-15', endDate: '2100-06-30' };
const PLACEMENT: PlacementData = { years: [YEAR, NEXT], year: YEAR, levels: OVERVIEW.levels };

const enrollment = (over: Partial<Enrollment> = {}): Enrollment => ({
  id: 'en1',
  version: 3,
  academicYearId: 'y1',
  academicYearLabel: '2026-2027',
  yearEndDate: '2099-06-30',
  establishment: { id: 'e1', nameFr: 'Collège' },
  placements: [
    {
      level: level7,
      schoolClass: { id: '7B2', name: '7B2' },
      fromDate: '2026-11-10',
      toDate: null,
    },
    {
      level: level7,
      schoolClass: { id: '7B1', name: '7B1' },
      fromDate: '2026-09-15',
      toDate: '2026-11-09',
    },
  ],
  endedOn: null,
  endReason: null,
  allowedActions: ['CHANGE_CLASS', 'CANCEL'],
  ...over,
});

const fetchMock = vi.fn();
const bodyOf = (call: number) => JSON.parse(fetchMock.mock.calls[call][1].body);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  nav.refresh.mockReset();
  nav.push.mockReset();
});

// ------------------------------------------------------------------ classes page (AC-14)

function renderClasses(
  props: Partial<React.ComponentProps<typeof ClassesView>> = {},
  locale: 'fr' | 'ar' = 'fr',
) {
  return renderWithIntl(
    <ClassesView
      tenantId="t"
      establishmentId="e1"
      overview={OVERVIEW}
      yearStart={YEAR.startDate}
      manageHref="/settings/establishments/e1/classes"
      canWrite
      addStudents={vi.fn()}
      {...props}
    />,
    locale,
  );
}

describe('ClassesView (AC-14)', () => {
  it('totals, and the places of each class', () => {
    renderClasses();
    const totals = [...screen.getByTestId('classes-totals').children].map((e) => e.textContent);
    expect(totals).toEqual(['5 classes', '140 élèves', '5 élèves sans classe']);
    const rows = within(screen.getByTestId('level-7B')).getAllByTestId('class-row');
    expect(rows[0]).toHaveTextContent('30 / 30');
    expect(rows[0]).toHaveTextContent('Complète');
    expect(rows[1]).toHaveTextContent('6 places libres');
    expect(rows[2]).toHaveTextContent('1 élève en plus');
    expect(rows[3]).toHaveTextContent('Sans limite');
    expect(screen.getByTestId('class-link-7B2')).toHaveAttribute('href', '/classes/e1/y1/7B2');
    expect(
      within(screen.getByTestId('level-8B')).queryByTestId('level-without-class'),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('place-8B')).not.toBeInTheDocument();
    expect(screen.getByTestId('place-7B')).toBeInTheDocument();
  });

  it('nobody is placed by a reader, nor in a year that is over', () => {
    const { unmount } = renderClasses({ canWrite: false, manageHref: null });
    expect(screen.queryByTestId('place-7B')).not.toBeInTheDocument();
    expect(screen.queryByTestId('classes-manage')).not.toBeInTheDocument();
    unmount();
    renderClasses({ overview: { ...OVERVIEW, open: false } });
    expect(screen.queryByTestId('place-7B')).not.toBeInTheDocument();
  });

  it('ar: Arabic labels and dual forms', () => {
    renderClasses(
      {
        overview: {
          ...OVERVIEW,
          levels: [{ level: level7, classes: [klass('7B1', 28)], withoutClassCount: 2 }],
        },
      },
      'ar',
    );
    expect(screen.getByTestId('level-7B')).toHaveTextContent('السنة السابعة أساسي');
    expect(screen.getByTestId('level-7B')).toHaveTextContent('مكانان شاغران');
    expect(screen.getByTestId('level-without-class')).toHaveTextContent('تلميذان دون قسم');
  });
});

// ------------------------------------------------------------------ several students (AC-6, AC-16)

const pupil = (n: number): Candidate => ({
  id: `s${n}`,
  matricule: `0000${n}`,
  lastNameFr: 'Ayari',
  firstNameFr: `Malek${n}`,
  age: 12,
  gender: 'MALE',
});

function renderAdd(props: Partial<React.ComponentProps<typeof AddStudentsDialog>> = {}) {
  const add = vi.fn().mockResolvedValue({ ok: true });
  const onDone = vi.fn();
  renderWithIntl(
    <AddStudentsDialog
      tenantId="t"
      establishmentId="e1"
      academicYearId="y1"
      yearStart={YEAR.startDate}
      level={OVERVIEW.levels[0]}
      action={add}
      onClose={vi.fn()}
      onDone={onDone}
      {...props}
    />,
  );
  return { add, onDone };
}

const answers = (byKind: Record<string, CandidatePage>) =>
  fetchMock.mockImplementation(async (_url: string, init: { body: string }) =>
    Response.json(byKind[JSON.parse(init.body).kind]),
  );

describe('AddStudentsDialog (AC-6, AC-16)', () => {
  it('from a class: two lists; more students than places are warned, then confirmed', async () => {
    answers({
      WITHOUT_CLASS: { total: 2, students: [pupil(1), pupil(2)] },
      NOT_ENROLLED: { total: 1, students: [pupil(3)] },
    });
    const { add, onDone } = renderAdd({ fixedClassId: '7B1' });
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByTestId('add-tab-NOT_ENROLLED')).toHaveTextContent('1'));
    await user.click(screen.getByTestId('add-save'));
    expect(screen.getByTestId('add-none')).toBeInTheDocument();

    await user.click(screen.getAllByTestId('add-candidate')[0]);
    await user.click(screen.getByTestId('add-tab-NOT_ENROLLED'));
    await user.click(screen.getByTestId('add-candidate'));
    expect(screen.getByTestId('capacity-warning')).toHaveTextContent('32 élèves pour 30 places');
    expect(screen.getByTestId('capacity-warning')).toHaveTextContent('places libres : 6');
    expect(screen.getByTestId('add-save')).toHaveTextContent('Ajouter quand même 2 élèves');

    await user.click(screen.getByTestId('add-save'));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(2));
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        schoolClassId: '7B1',
        studentIds: ['s1', 's3'],
        confirmOverCapacity: true,
      }),
    );
  });

  it('"Les placer": the class is chosen, only students without a class are offered', async () => {
    answers({ WITHOUT_CLASS: { total: 120, students: [pupil(1)] } });
    const { add } = renderAdd();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('add-candidate'));
    expect(screen.getByTestId('add-more')).toHaveTextContent('Les 1 premiers sur 120');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(bodyOf(0)).toMatchObject({ offeredLevelId: 'l7', kind: 'WITHOUT_CLASS' });

    await user.click(screen.getByTestId('add-save'));
    expect(screen.getByTestId('add-class-error')).toBeInTheDocument();
    expect(add).not.toHaveBeenCalled();
    await choose(screen.getByTestId('add-class'), '7B2');
    expect(screen.getByTestId('add-after')).toHaveTextContent(
      'Après l’ajout : 25 élèves · 5 places libres',
    );
    await user.click(screen.getByTestId('add-save'));
    await waitFor(() =>
      expect(add).toHaveBeenCalledWith(
        expect.objectContaining({ schoolClassId: '7B2', confirmOverCapacity: false }),
      ),
    );
  });

  it('a student placed meanwhile: nobody added, the list is asked again', async () => {
    answers({ WITHOUT_CLASS: { total: 1, students: [pupil(1)] } });
    const add = vi.fn().mockResolvedValue({
      ok: false,
      fieldErrors: { 'studentIds[0]': 'enrollment.notCandidate' },
    });
    renderAdd({ action: add });
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('add-candidate'));
    await choose(screen.getByTestId('add-class'), '7B2');
    await user.click(screen.getByTestId('add-save'));
    expect(await screen.findByTestId('add-students-changed')).toBeInTheDocument();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId('add-candidate')).not.toBeChecked();
  });
});

// ------------------------------------------------------------------ student page (AC-8, AC-9)

function renderCard(enrollments: EnrollmentList | null) {
  const actions = {
    enroll: vi.fn().mockResolvedValue({ ok: true }),
    change: vi.fn().mockResolvedValue({ ok: true }),
    cancel: vi.fn().mockResolvedValue({ ok: true }),
  };
  renderWithIntl(
    <EnrollmentsCard
      tenantId="t"
      student={{ id: 's1', name: 'Yassine Ben Salah' }}
      establishmentId="e1"
      today="2026-12-22"
      enrollments={enrollments}
      actions={actions}
    />,
  );
  return actions;
}

describe('EnrollmentsCard and ChangeClassDialog', () => {
  it('shows each class with its dates; past years end with the year', () => {
    renderCard({
      canEnroll: false,
      content: [
        enrollment(),
        enrollment({
          id: 'en0',
          academicYearLabel: '2025-2026',
          yearEndDate: '2026-06-30',
          establishment: { id: 'e2', nameFr: 'École – Ariana' },
          placements: [{ level: level7, schoolClass: null, fromDate: '2025-09-15', toDate: null }],
          allowedActions: [],
        }),
      ],
    });
    const rows = screen.getAllByTestId('enrollment-row');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('10/11/2026');
    expect(rows[0]).toHaveTextContent('En cours');
    expect(rows[1]).toHaveTextContent('09/11/2026');
    expect(rows[2]).toHaveTextContent('École – Ariana');
    expect(rows[2]).toHaveTextContent('Sans classe');
    expect(rows[2]).toHaveTextContent('30/06/2026');
  });

  it('changes the class: the current one is not offered, a choice is needed', async () => {
    fetchMock.mockImplementation(async () => Response.json(PLACEMENT));
    const actions = renderCard({ canEnroll: false, content: [enrollment()] });
    const user = userEvent.setup();
    await user.click(screen.getByTestId('change-class'));
    await screen.findByTestId('cc-classes');
    expect(screen.queryByTestId('cc-class-7B2')).not.toBeInTheDocument();
    await user.click(screen.getByTestId('cc-save'));
    expect(screen.getByTestId('cc-class-error')).toBeInTheDocument();
    expect(actions.change).not.toHaveBeenCalled();

    await user.click(within(screen.getByTestId('cc-class-7B1')).getByRole('radio'));
    expect(screen.getByTestId('capacity-warning')).toHaveTextContent('31 élèves pour 30 places');
    expect(screen.getByTestId('cc-history')).toHaveTextContent('reste dans sa scolarité');
    await user.click(screen.getByTestId('cc-save'));
    await waitFor(() =>
      expect(actions.change).toHaveBeenCalledWith(
        expect.objectContaining({
          enrollmentId: 'en1',
          version: 3,
          offeredLevelId: 'l7',
          schoolClassId: '7B1',
          confirmOverCapacity: true,
        }),
      ),
    );
  });

  it('cancels the enrollment after a confirmation', async () => {
    fetchMock.mockImplementation(async () => Response.json(PLACEMENT));
    const actions = renderCard({ canEnroll: false, content: [enrollment()] });
    const user = userEvent.setup();
    await user.click(screen.getByTestId('change-class'));
    await user.click(await screen.findByTestId('cc-cancel-enrollment'));
    expect(actions.cancel).not.toHaveBeenCalled();
    await user.click(screen.getByTestId('cancel-enrollment-dialog-confirm'));
    await waitFor(() =>
      expect(actions.cancel).toHaveBeenCalledWith(
        expect.objectContaining({ enrollmentId: 'en1', version: 3 }),
      ),
    );
  });

  it('next year: proposed when the current one is taken, from its first day', async () => {
    fetchMock.mockImplementation(async (_url: string, init: { body: string }) =>
      Response.json(
        JSON.parse(init.body).academicYearId === 'y2' ? { ...PLACEMENT, year: NEXT } : PLACEMENT,
      ),
    );
    const actions = renderCard({ canEnroll: true, content: [enrollment()] });
    const user = userEvent.setup();
    await user.click(screen.getByTestId('enroll-student'));
    expect(await screen.findByTestId('cc-not-started')).toHaveTextContent('15 septembre 2099');
    await choose(screen.getByTestId('cc-level'), 'l8');
    await user.click(screen.getByTestId('cc-save'));
    await waitFor(() =>
      expect(actions.enroll).toHaveBeenCalledWith(
        expect.objectContaining({
          academicYearId: 'y2',
          offeredLevelId: 'l8',
          schoolClassId: '',
          fromDate: undefined,
        }),
      ),
    );
  });

  it('not enrolled, or the list did not load', () => {
    renderCard({ canEnroll: false, content: [] });
    expect(screen.getByTestId('enrollments-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('enroll-student')).not.toBeInTheDocument();
    renderCard(null);
    expect(screen.getByTestId('enrollments-error')).toBeInTheDocument();
  });
});
