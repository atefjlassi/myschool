import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import type { StaffAccess, StaffMember } from '@/features/staff/types';
import { ClassesGone } from './components/ClassesGone';
import { ClassSubjects } from './components/ClassSubjects';
import { ClassTeachers } from './components/ClassTeachers';
import { MyClassesView } from './components/MyClassesView';
import { MyClassView } from './components/MyClassView';
import { TeacherClassesCard } from './components/TeacherClassesCard';
import { sortPupils } from './pupils';
import type { MyClasses, MyPupil, TeacherClasses, TeacherSchool } from './types';

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => router,
  Link: (props: React.ComponentProps<'a'> & { prefetch?: boolean }) => {
    const anchor = { ...props };
    delete anchor.prefetch;
    return <a {...anchor} data-prefetch={String(props.prefetch)} />;
  },
}));

const TENANT = '0193b1c2-7a00-7000-8000-00000000000a';
const S1 = { id: '0193b1c2-7a00-7000-8000-000000000501', nameFr: 'Primaire', nameAr: 'الابتدائية' };
const S2 = { id: '0193b1c2-7a00-7000-8000-000000000502', nameFr: 'Collège', nameAr: null };
const level = (n: number) => ({
  id: `l${n}`,
  catalogLevelId: `k${n}`,
  labelFr: `${n}ème année de base`,
  labelAr: 'السنة السابعة أساسي',
  shortCode: `${n}B`,
});
const summary = (name: string, n: number, pupilCount: number) => ({
  schoolClassId: name,
  name,
  level: level(n),
  pupilCount,
});
const pupil = (
  matricule: string,
  fr: [string, string] | null,
  ar: [string, string] | null,
  gender: MyPupil['gender'] = 'FEMALE',
): MyPupil => ({
  matricule,
  gender,
  names: {
    lastNameFr: fr?.[0] ?? null,
    firstNameFr: fr?.[1] ?? null,
    lastNameAr: ar?.[0] ?? null,
    firstNameAr: ar?.[1] ?? null,
  },
});
const PUPILS = [
  pupil('00231', ['Zouari', 'Farah'], ['بن صالح', 'فرح']),
  pupil('00187', ['Élleuch', 'Youssef'], ['الواعر', 'يوسف'], 'MALE'),
  pupil('00290', ['Louati', 'Ines'], null, null),
  pupil('00284', null, ['الورغي', 'سليم'], 'MALE'),
];

beforeEach(() => vi.resetAllMocks());

describe('MyClassesView (AC-12)', () => {
  const one: MyClasses = {
    severalSchools: false,
    schools: [
      {
        establishment: S1,
        academicYearLabel: '2026-2027',
        classes: [
          {
            ...summary('7B1', 7, 12),
            subjects: [
              { nameFr: 'Français', nameAr: 'الفرنسية' },
              { nameFr: 'Anglais', nameAr: 'الإنجليزية' },
            ],
          },
          summary('8B1', 8, 1),
          summary('9B1', 9, 0),
        ],
      },
    ],
  };

  it('fr: one card per class with level and pupils; the school only when there are several', () => {
    renderWithIntl(<MyClassesView data={one} />);
    const cards = screen.getAllByTestId('my-class-card');
    expect(cards.map((c) => c.textContent)).toEqual([
      '7B7B112 élèves7ème année de baseFrançais, Anglais',
      '8B8B11 élève8ème année de baseMatière à préciser par l’école',
      '9B9B1Aucun élève9ème année de baseMatière à préciser par l’école',
    ]);
    // Opening a class is audited: never before the click.
    expect(cards[0]).toHaveAttribute('data-prefetch', 'false');
    expect(screen.getByText('2026-2027')).toBeInTheDocument();
    expect(screen.queryByText('Primaire')).not.toBeInTheDocument();
  });

  it('ar: two schools are named, in Arabic when there is a name', () => {
    const two = {
      severalSchools: true,
      schools: [one.schools[0], { ...one.schools[0], establishment: S2 }],
    };
    renderWithIntl(<MyClassesView data={two} onHome />, 'ar');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('أقسامي');
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'الابتدائية',
      'Collège',
    ]);
    expect(screen.getAllByTestId('my-class-card')[0]).toHaveTextContent('12 تلميذا');
  });

  it('no class, and classes that could not be loaded', async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithIntl(
      <MyClassesView data={{ severalSchools: false, schools: [] }} />,
    );
    expect(screen.getByTestId('my-classes-empty')).toHaveTextContent(
      'Aucune classe pour le moment.Votre école doit vous indiquer vos classes.',
    );
    unmount();
    renderWithIntl(<MyClassesView data={null} />);
    expect(screen.getByRole('alert')).toHaveTextContent("n'ont pas pu être chargées");
    await user.click(screen.getByTestId('retry'));
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe('MyClassView (AC-13)', () => {
  const show = (locale: 'fr' | 'ar', pupils: MyPupil[] | null = PUPILS) =>
    renderWithIntl(
      <MyClassView schoolClass={{ name: '7B1', level: level(7) }} pupils={pupils} backHref="/" />,
      locale,
    );

  it('sorts in the language of the page, without looking at accents', () => {
    expect(
      sortPupils(PUPILS, 'fr')
        .map((p) => p.matricule)
        .slice(0, 3),
    ).toEqual(['00187', '00290', '00231']);
    // A name that is missing in Arabic is sorted with the one that is shown.
    expect(
      sortPupils(PUPILS, 'ar')
        .map((p) => p.matricule)
        .slice(0, 3),
    ).toEqual(['00187', '00284', '00231']);
  });

  it('fr: both names, matricule, girl or boy, and what is missing', () => {
    show('fr');
    const lines = screen.getAllByTestId('my-pupil');
    expect(lines[0]).toHaveTextContent('1Élleuch Youssefالواعر يوسفGarçon00187');
    const ines = within(lines[1]);
    expect(ines.getByText('Louati Ines')).toHaveAttribute('dir', 'ltr');
    expect(ines.getByText('Fille ou garçon : non renseigné')).toBeInTheDocument();
    const arabicOnly = lines.find((l) => l.textContent?.includes('00284'))!;
    expect(arabicOnly.querySelectorAll('bdi[lang]')).toHaveLength(1);
    expect(screen.getByTestId('my-class-pupils')).toHaveTextContent('élèves4');
    expect(screen.getByTestId('my-class-girls')).toHaveTextContent('fille1');
    expect(screen.getByTestId('my-class-boys')).toHaveTextContent('garçons2');
    expect(screen.getByTestId('my-class-unknown')).toHaveTextContent('non renseigné1');
  });

  it('ar: the Arabic name first', () => {
    show('ar');
    expect(screen.getAllByTestId('my-pupil')[0]).toHaveTextContent('الواعر يوسفÉlleuch Youssef');
  });

  it('an empty class, and a list that did not load', () => {
    const { unmount } = show('fr', []);
    expect(screen.getByTestId('my-class-empty')).toHaveTextContent(
      'Aucun élève dans cette classe.',
    );
    unmount();
    show('fr', null);
    expect(screen.getByRole('alert')).toHaveTextContent("La liste des élèves n'a pas pu");
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('7B1');
  });
});

describe('ClassTeachers (AC-10)', () => {
  it('a link for who manages the staff; e-mail or "Nom non renseigné" without a name', () => {
    renderWithIntl(
      <ClassTeachers
        teachers={[
          { displayName: 'Amine G.', userId: 'u1', email: 'a@exemple.tn' },
          { displayName: null, userId: 'u2', email: 'n@exemple.tn' },
          { displayName: null, userId: null, email: null },
        ]}
      />,
    );
    expect(screen.getByTestId('class-teachers')).toHaveTextContent(
      'Amine G., n@exemple.tn, Nom non renseigné',
    );
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/settings/staff/u1',
      '/settings/staff/u2',
    ]);
  });
});

describe('ClassSubjects (F-201 AC-19)', () => {
  const amine = { displayName: 'Amine G.', userId: 'u1', email: 'a@x.tn', hasSubject: true };
  const nadia = { displayName: 'Nadia K.', userId: 'u2', email: 'n@x.tn', hasSubject: false };
  const data = {
    content: [amine, nadia],
    subjects: [
      {
        levelSubjectId: 's1',
        names: { nameFr: 'Arabe', nameAr: 'العربية' },
        counted: true,
        coefficient: '1.5',
        teachers: [amine],
      },
      {
        levelSubjectId: 's2',
        names: { nameFr: 'Robotique', nameAr: 'الروبوتيك' },
        counted: false,
        coefficient: null,
        teachers: [],
      },
    ],
  };

  it('fr: coefficient, teachers, and who has no subject yet', () => {
    renderWithIntl(<ClassSubjects data={data} levelHref="/level" />);
    const [arabic, robotics] = screen.getAllByTestId('class-subject');
    expect(arabic).toHaveTextContent('Arabeالعربية1,5Amine G.');
    expect(robotics).toHaveTextContent('Ne compte pasSans enseignant');
    expect(screen.getByText('1 matière n’a pas encore d’enseignant.')).toBeInTheDocument();
    expect(screen.getByTestId('class-teachers-to-say')).toHaveTextContent('Nadia K.');
    expect(screen.getByTestId('class-subjects-staff')).toHaveAttribute('href', '/settings/staff');
  });

  it('ar, for a secretary: no link to the staff', () => {
    renderWithIntl(<ClassSubjects data={data} levelHref={null} />, 'ar');
    expect(screen.queryByTestId('class-subjects-staff')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('class-subject')[0]).toHaveTextContent('العربيةArabe1,5');
  });

  it('no subject in the level, and a list that did not load', () => {
    const { unmount } = renderWithIntl(
      <ClassSubjects data={{ content: [nadia], subjects: [] }} levelHref="/level" />,
    );
    expect(screen.getByRole('link', { name: 'Ouvrir les matières du niveau' })).toHaveAttribute(
      'href',
      '/level',
    );
    expect(screen.getByTestId('class-teachers-to-say')).toHaveTextContent('Nadia K.');
    unmount();
    renderWithIntl(<ClassSubjects data={null} levelHref={null} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});

describe('TeacherClassesCard (AC-6)', () => {
  const access = (id: string, establishment: StaffAccess['establishment']): StaffAccess => ({
    id,
    role: 'TEACHER',
    establishment,
    since: '2026-09-15T08:00:00Z',
    manageable: true,
    version: 0,
  });
  const AMINE: StaffMember = {
    userId: '0193b1c2-7a00-7000-8000-000000000104',
    displayName: 'Amine G.',
    email: 'amine@exemple.tn',
    self: false,
    since: '2026-09-15T08:00:00Z',
    accesses: [access('a1', S1), access('a2', S2)],
    stopped: null,
    pendingInvitations: 0,
    stoppable: true,
  };
  const held = (...names: string[]): TeacherClasses => ({
    academicYearId: 'y1',
    academicYearLabel: '2026-2027',
    open: true,
    classes: names.map((name) => ({
      schoolClassId: name,
      name,
      level: level(6),
      since: '2026-09-16',
    })),
  });
  const choice = (name: string) => ({
    id: name,
    name,
    capacity: null,
    studentCount: 3,
    girlCount: 1,
    boyCount: 2,
    version: 0,
  });
  const levels = [
    { level: level(6), withoutClassCount: 0, classes: ['6B1', '6B2', '6B3'].map(choice) },
  ] as unknown as TeacherSchool['levels'];
  const PRIMARY: TeacherSchool = { id: S1.id, label: 'Primaire', data: held('6B1', '6B2'), levels };
  const COLLEGE: TeacherSchool = { id: S2.id, label: 'Collège', data: held(), levels: [] };
  const actions = {
    add: vi.fn(),
    remove: vi.fn(),
    subjectsOf: vi.fn(),
    setSubjects: vi.fn(),
  };
  const show = (schools = [PRIMARY, COLLEGE], readOnly = false, locale: 'fr' | 'ar' = 'fr') =>
    renderWithIntl(
      <TeacherClassesCard
        tenantId={TENANT}
        member={AMINE}
        schools={schools}
        showSchools
        readOnly={readOnly}
        actions={actions}
      />,
      locale,
    );

  it('the classes of each school, since when; nothing to click when suspended', () => {
    show([PRIMARY, COLLEGE], true);
    expect(screen.getAllByTestId('teacher-class')[0]).toHaveTextContent(
      '6B6B16ème année de basedepuis le 16/09/2026Matière à préciser',
    );
    expect(screen.getByTestId('teacher-classes-empty')).toHaveTextContent(
      'Aucune classe cette année.',
    );
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('a year that has ended, no year, and a school that did not load', () => {
    show([
      { ...PRIMARY, data: { ...held('6B1'), open: false } },
      { ...COLLEGE, data: { ...held(), open: false, academicYearId: null } },
      { ...COLLEGE, id: 's3', data: null },
    ]);
    const [ended, none, failed] = screen.getAllByTestId('teacher-school');
    expect(ended).toHaveTextContent("L'année scolaire est terminée");
    expect(none).toHaveTextContent("n'a pas encore d'année scolaire");
    expect(within(failed).getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByTestId('teacher-classes-add')).not.toBeInTheDocument();
  });

  it('adds: those already given are ticked and locked, one at least is needed', async () => {
    const user = userEvent.setup();
    actions.add.mockResolvedValue({ ok: true, data: held() });
    actions.subjectsOf.mockResolvedValue([]);
    show();
    await user.click(screen.getByRole('button', { name: 'Ajouter des classes, Primaire' }));
    const dialog = within(await screen.findByTestId('choose-classes-dialog'));
    const boxes = dialog.getAllByRole('checkbox');
    expect(boxes.map((b) => b.getAttribute('aria-checked'))).toEqual(['true', 'true', 'false']);
    expect(boxes[0]).toHaveAttribute('aria-disabled', 'true');
    await user.click(dialog.getByTestId('choose-classes-submit'));
    expect(dialog.getByRole('alert')).toHaveTextContent('Choisissez au moins une classe.');
    expect(actions.add).not.toHaveBeenCalled();
    await user.click(boxes[2]);
    expect(dialog.queryByRole('alert')).not.toBeInTheDocument();
    expect(dialog.getByTestId('choose-classes-submit')).toHaveTextContent('Ajouter 1 classe');
    await user.click(dialog.getByTestId('choose-classes-submit'));
    const teacher = { userId: AMINE.userId, establishmentId: S1.id };
    expect(actions.add).toHaveBeenCalledWith(TENANT, teacher, ['6B3']);
    expect(await screen.findByTestId('teacher-classes-done')).toHaveTextContent(
      'La classe est ajoutée.',
    );
    // F-201 AC-13: what is given in this class is the next question.
    expect(await screen.findByTestId('choose-subjects-dialog')).toHaveTextContent('en 6B3');
  });

  describe('subjects (F-201 AC-13 to AC-17)', () => {
    const teacher = (userId: string, displayName: string) => ({ userId, displayName });
    const subject = (id: string, nameFr: string, nameAr: string, ...teachers: object[]) => ({
      levelSubjectId: id,
      names: { nameFr, nameAr },
      counted: true,
      coefficient: '1',
      teachers,
    });
    const OF_6B1 = [
      subject('s-ar', 'Arabe', 'العربية', teacher('u-n', 'Nadia K.')),
      subject('s-ma', 'Mathématiques', 'الرياضيات', teacher(AMINE.userId, 'Amine G.')),
      subject('s-in', 'Informatique', 'الإعلامية'),
    ];
    const open = async (user: ReturnType<typeof userEvent.setup>, name = '6B1') => {
      await user.click(screen.getByRole('button', { name: `Choisir les matières en ${name}` }));
      return within(await screen.findByTestId('choose-subjects-dialog'));
    };

    it('what is given is shown on the class', () => {
      const data = held('6B1');
      data.classes[0].subjects = [
        { levelSubjectId: 's-ma', names: { nameFr: 'Mathématiques', nameAr: 'الرياضيات' } },
      ];
      const { unmount } = show([{ ...PRIMARY, data }]);
      expect(screen.getByTestId('teacher-class-subjects')).toHaveTextContent('Mathématiques');
      expect(screen.getByRole('button', { name: 'Matières en 6B1' })).toBeInTheDocument();
      unmount();
      show([{ ...PRIMARY, data }], false, 'ar');
      expect(screen.getByTestId('teacher-class-subjects')).toHaveTextContent('الرياضيات');
    });

    it('ticks what they have, names the colleagues, and gives the same in another class', async () => {
      const user = userEvent.setup();
      actions.subjectsOf.mockResolvedValue(OF_6B1);
      actions.setSubjects.mockResolvedValue({ ok: true, data: held('6B1') });
      show();
      const dialog = await open(user);
      const lines = await dialog.findAllByTestId('choose-subject');
      expect(lines[0]).toHaveTextContent('Déjà : Nadia K.');
      expect(lines[1]).not.toHaveTextContent('Déjà');
      expect(within(lines[1]).getByRole('checkbox')).toBeChecked();
      expect(actions.subjectsOf).toHaveBeenCalledWith(TENANT, {
        establishmentId: S1.id,
        academicYearId: 'y1',
        schoolClassId: '6B1',
      });
      await user.click(within(lines[2]).getByRole('checkbox'));
      await user.click(within(dialog.getByTestId('choose-also')).getByRole('checkbox'));
      expect(dialog.getByTestId('choose-subjects-submit')).toHaveTextContent(
        'Enregistrer 2 matières',
      );
      await user.click(dialog.getByTestId('choose-subjects-submit'));
      expect(actions.setSubjects).toHaveBeenCalledWith(
        TENANT,
        { userId: AMINE.userId, establishmentId: S1.id },
        { schoolClassIds: ['6B1', '6B2'], levelSubjectIds: ['s-ma', 's-in'] },
      );
      expect(await screen.findByTestId('teacher-classes-done')).toHaveTextContent(
        'Les matières sont enregistrées.',
      );
    });

    it('"Toutes les matières", then none: the class stays without a subject', async () => {
      const user = userEvent.setup();
      actions.subjectsOf.mockResolvedValue(OF_6B1);
      show();
      const dialog = await open(user);
      const all = await dialog.findByRole('checkbox', { name: /Toutes les matières/ });
      expect(all).toHaveAttribute('aria-checked', 'mixed');
      await user.click(all);
      expect(dialog.getByTestId('choose-subjects-submit')).toHaveTextContent(
        'Enregistrer 3 matières',
      );
      await user.click(all);
      expect(dialog.getByTestId('choose-subjects-submit')).toHaveTextContent(
        'Enregistrer sans matière',
      );
    });

    it('a level without subjects says where to go; a failure says so', async () => {
      const user = userEvent.setup();
      actions.subjectsOf.mockResolvedValueOnce([]);
      const { unmount } = show();
      const dialog = await open(user);
      expect(await dialog.findByTestId('choose-subjects-level')).toHaveAttribute(
        'href',
        `/settings/establishments/${S1.id}/subjects/l6?year=y1`,
      );
      expect(dialog.queryByTestId('choose-subjects-submit')).not.toBeInTheDocument();
      unmount();
      actions.subjectsOf.mockResolvedValueOnce(null);
      show();
      expect(await (await open(user)).findByRole('alert')).toBeInTheDocument();
    });
  });

  it('removes after a question that says what is left; a refusal keeps the question', async () => {
    const user = userEvent.setup();
    actions.remove.mockResolvedValue({ ok: false, code: 'teacher.noAccess' });
    show();
    await user.click(screen.getByRole('button', { name: 'Retirer 6B2' }));
    const dialog = await screen.findByTestId('remove-class-dialog');
    expect(dialog).toHaveTextContent('Retirer la classe 6B2 à Amine G. ?');
    expect(dialog).toHaveTextContent('Il lui reste une classe (Primaire) : 6B1.');
    await user.click(within(dialog).getByTestId('remove-class-dialog-confirm'));
    expect(await screen.findByTestId('staff-error')).toHaveTextContent(
      "n'enseigne plus dans cette école",
    );
    // The page is out of date: it is loaded again.
    expect(router.refresh).toHaveBeenCalled();
    expect(screen.getByTestId('remove-class-dialog')).toBeInTheDocument();
  });

  it('ar: names of schools and dates', () => {
    show([{ ...PRIMARY, label: 'الابتدائية' }], false, 'ar');
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      'الأقسامالسنة الدراسية 2026-2027',
    );
    expect(screen.getAllByTestId('teacher-class')[0]).toHaveTextContent('منذ 16/09/2026');
  });

  it('ClassesGone (AC-17): how many and which, unknown, or nothing to say', async () => {
    const load = vi.fn().mockResolvedValueOnce(['6B1', '6B2', '7B1']);
    const gone = (accesses: StaffAccess[]) => (
      <ClassesGone tenantId={TENANT} userId={AMINE.userId} accesses={accesses} load={load} />
    );
    const first = renderWithIntl(gone(AMINE.accesses));
    await waitFor(() =>
      expect(screen.getByTestId('classes-gone')).toHaveTextContent(
        'Ses 3 classes sont aussi retirées : 6B1, 6B2 et 7B1. Si vous redonnez l’accès'.replace(
          '’',
          "'",
        ),
      ),
    );
    expect(load).toHaveBeenCalledWith(TENANT, AMINE.userId, [S1.id, S2.id]);
    first.unmount();

    load.mockResolvedValueOnce(null);
    const second = renderWithIntl(gone([AMINE.accesses[0]]));
    expect(await screen.findByText(/Ses classes dans cette école/)).toBeInTheDocument();
    second.unmount();

    load.mockResolvedValueOnce([]);
    const third = renderWithIntl(gone([AMINE.accesses[0]]));
    await waitFor(() => expect(screen.queryByTestId('classes-gone')).not.toBeInTheDocument());
    third.unmount();

    load.mockClear();
    renderWithIntl(gone([{ ...AMINE.accesses[0], role: 'SECRETARY' }]));
    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByTestId('classes-gone')).not.toBeInTheDocument();
  });
});
