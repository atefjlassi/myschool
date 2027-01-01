import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { LevelSubjectsForm } from './components/LevelSubjectsForm';
import { SubjectsOverview } from './components/SubjectsOverview';
import type { SubjectsPage } from './data';
import type { LevelSubjects, ReadOnly, Subject } from './types';

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => router,
  Link: (props: React.ComponentProps<'a'> & { prefetch?: boolean }) => {
    const anchor = { ...props };
    delete anchor.prefetch;
    return <a {...anchor} />;
  },
}));

const TENANT = '0193b1c2-7a00-7000-8000-00000000000a';
const PATH = { establishmentId: 'e1', academicYearId: 'y1' };
const level = (code: string, labelFr: string, labelAr: string) => ({
  id: `level-${code}`,
  catalogLevelId: `c-${code}`,
  labelFr,
  labelAr,
  shortCode: code,
});
const L7 = level('7B', '7ème année de base', 'السنة السابعة أساسي');
const L8 = level('8B', '8ème année de base', 'السنة الثامنة أساسي');
const L4 = level('4L', '4ème année secondaire — Lettres', 'السنة الرابعة ثانوي — آداب');
const names = (nameFr: string, nameAr: string) => ({ nameFr, nameAr });

beforeEach(() => vi.resetAllMocks());

describe('SubjectsOverview (AC-1 to AC-3)', () => {
  const summary = (
    of: typeof L7,
    cycle: 'PREPARATORY' | 'SECONDARY',
    state: 'EMPTY' | 'INCOMPLETE' | 'COMPLETE',
    subjectCount: number,
    missingCoefficients: number,
    coefficientTotal: string,
  ) => ({ level: of, cycle, state, subjectCount, missingCoefficients, coefficientTotal });
  const PAGE: SubjectsPage = {
    overview: {
      academicYearLabel: '2026-2027',
      open: true,
      levels: [
        summary(L7, 'PREPARATORY', 'COMPLETE', 16, 0, '24.5'),
        summary(L8, 'PREPARATORY', 'INCOMPLETE', 12, 1, '3'),
        summary(L4, 'SECONDARY', 'EMPTY', 0, 0, '0'),
      ],
    },
    usual: [
      {
        level: L4,
        checked: false,
        coefficientTotal: null,
        subjects: [{ names: names('Arabe', 'العربية'), coefficient: null }],
      },
    ],
  };
  const fill = vi.fn();
  const show = (
    data: SubjectsPage | null = PAGE,
    readOnly: ReadOnly = null,
    locale: 'fr' | 'ar' = 'fr',
  ) =>
    renderWithIntl(
      <SubjectsOverview
        tenantId={TENANT}
        path={PATH}
        data={data}
        readOnly={readOnly}
        fill={fill}
      />,
      locale,
    );

  it('fr: the state of each level, by cycle', () => {
    show();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Préparatoire (collège)',
      'Secondaire',
    ]);
    const lines = screen.getAllByTestId('subjects-level');
    expect(lines[0]).toHaveTextContent('16 matières · total des coefficients 24,5');
    expect(lines[0]).toHaveTextContent('Complet');
    expect(lines[1]).toHaveTextContent('À compléter : 1 coefficient');
    expect(lines[2]).toHaveTextContent('Aucune matière');
    expect(
      screen.getByRole('link', { name: 'Ouvrir les matières : 7ème année de base' }),
    ).toHaveAttribute('href', '/settings/establishments/e1/subjects/level-7B?year=y1');
  });

  it('ar: names, counts and buttons', () => {
    show(PAGE, null, 'ar');
    const lines = screen.getAllByTestId('subjects-level');
    expect(lines[0]).toHaveTextContent('السنة السابعة أساسي');
    expect(lines[0]).toHaveTextContent('16 مادة · مجموع الضوارب 24,5');
    expect(lines[1]).toHaveTextContent('للإكمال: ضارب واحد');
  });

  it.each([
    ['ended', 'Cette année scolaire est terminée.'],
    ['suspended', 'Votre organisation est suspendue'],
  ] as const)('%s: can be read, nothing to fill', (reason, text) => {
    show(PAGE, reason);
    expect(screen.getByTestId('subjects-read-only')).toHaveTextContent(text);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    // An empty level can still be opened.
    expect(screen.getAllByTestId('level-open')).toHaveLength(3);
  });

  it('did not load; no level open', () => {
    const { unmount } = show(null);
    expect(screen.getByRole('alert')).toHaveTextContent('Les matières n’ont pas pu être chargées.');
    unmount();
    show({ overview: { ...PAGE.overview, levels: [] }, usual: [] });
    expect(screen.getByTestId('subjects-no-level')).toBeInTheDocument();
  });

  it('nothing yet: the usual list is the first thing to do', () => {
    show({
      ...PAGE,
      overview: { ...PAGE.overview, levels: [PAGE.overview.levels[2]] },
    });
    expect(screen.getByText('Vos niveaux n’ont pas encore de matières')).toBeInTheDocument();
  });

  it('fills after the preview; nothing is sent before', async () => {
    const user = userEvent.setup();
    fill.mockResolvedValue({ ok: true, data: PAGE.overview });
    show();
    await user.click(screen.getByTestId('level-fill'));
    const dialog = within(await screen.findByTestId('fill-dialog'));
    expect(dialog.getByTestId('fill-level')).toHaveTextContent(
      '1 matière, sans coefficient : à saisir par l’école',
    );
    expect(dialog.getByTestId('fill-preview')).toHaveTextContent('Arabe');
    expect(dialog.getByRole('note')).toHaveTextContent(
      'Coefficients indicatifs. Comparez-les avec le bulletin de votre école.',
    );
    await user.click(dialog.getByRole('checkbox'));
    expect(dialog.getByTestId('fill-submit')).toBeDisabled();
    expect(fill).not.toHaveBeenCalled();
    await user.click(dialog.getByRole('checkbox'));
    await user.click(dialog.getByTestId('fill-submit'));
    expect(fill).toHaveBeenCalledWith(TENANT, PATH, ['level-4L']);
    expect(await screen.findByTestId('subjects-filled')).toHaveTextContent('Le niveau est rempli.');
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe('LevelSubjectsForm (AC-4 to AC-12)', () => {
  const ARABIC = names('Arabe', 'العربية');
  const ENGLISH = names('Anglais', 'الإنجليزية');
  const MATHS = names('Mathématiques', 'الرياضيات');
  const line = (id: string, of: typeof ARABIC, coefficient: string | null, teacherCount = 0) => ({
    id: `ls-${id}`,
    subjectId: id,
    names: of,
    counted: true,
    coefficient,
    teacherCount,
  });
  const LEVEL: LevelSubjects = {
    level: L7,
    version: 5,
    academicYearLabel: '2026-2027',
    open: true,
    classNames: ['7B1', '7B2'],
    state: 'COMPLETE',
    coefficientTotal: '8.5',
    subjects: [line('ar', ARABIC, '4'), line('en', ENGLISH, '1.5', 2), line('ma', MATHS, '3')],
  };
  const SCHOOL: Subject[] = [
    { id: 'ar', ...ARABIC, version: 0 },
    { id: 'en', ...ENGLISH, version: 0 },
    { id: 'ma', ...MATHS, version: 0 },
    { id: 'mu', ...names('Éducation musicale', 'التربية الموسيقية'), version: 0 },
  ];
  const actions = {
    save: vi.fn(),
    read: vi.fn(),
    teachersOf: vi.fn(),
    create: vi.fn(),
    rename: vi.fn(),
  };
  const path = { ...PATH, offeredLevelId: L7.id };
  const show = (initial = LEVEL, readOnly: ReadOnly = null, locale: 'fr' | 'ar' = 'fr') =>
    renderWithIntl(
      <LevelSubjectsForm
        tenantId={TENANT}
        path={path}
        schoolName="Collège"
        initial={initial}
        schoolSubjects={SCHOOL}
        readOnly={readOnly}
        actions={actions}
      />,
      locale,
    );
  const row = (name: string) =>
    within(screen.getAllByTestId('level-subject').find((r) => r.textContent?.includes(name))!);
  const field = (name: string) =>
    screen.getByRole('textbox', { name: `Coefficient — ${name}` }) as HTMLInputElement;
  const retype = async (user: ReturnType<typeof userEvent.setup>, name: string, value: string) => {
    await user.clear(field(name));
    if (value) await user.type(field(name), value);
  };
  const sent = () => actions.save.mock.calls[0][2];

  it('fr: order, both names, comma; no bar before a change', () => {
    show();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('7ème année de base');
    expect(screen.getByTestId('fact-total')).toHaveTextContent('8,5');
    expect(screen.getByTestId('fact-classes')).toHaveTextContent('7B1, 7B2');
    expect(screen.getAllByTestId('level-subject')[1]).toHaveTextContent('Anglaisالإنجليزية');
    expect(field('Anglais')).toHaveValue('1,5');
    expect(screen.queryByTestId('unsaved-bar')).not.toBeInTheDocument();
    expect(screen.getByTestId('level-subjects-back')).toHaveAttribute(
      'href',
      '/settings/establishments/e1/subjects?year=y1',
    );
  });

  it('ar: the Arabic name first', () => {
    show(LEVEL, null, 'ar');
    expect(screen.getAllByTestId('level-subject')[0]).toHaveTextContent('العربيةArabe');
    expect(screen.getByRole('textbox', { name: 'الضارب — الإنجليزية' })).toHaveValue('1,5');
  });

  it('a change is marked and counted; the total follows; saved as text with a point', async () => {
    const user = userEvent.setup();
    actions.save.mockResolvedValue({ ok: true, data: { ...LEVEL, version: 6 } });
    show();
    await retype(user, 'Arabe', '2,5');
    expect(row('Arabe').getByTestId('row-unsaved')).toBeInTheDocument();
    expect(screen.getByTestId('unsaved-bar')).toHaveTextContent('1 changement non enregistré');
    expect(screen.getByTestId('fact-total')).toHaveTextContent('7');
    await user.click(screen.getByTestId('level-subjects-save'));
    expect(actions.save).toHaveBeenCalledWith(TENANT, path, {
      version: 5,
      subjects: [
        { subjectId: 'ar', counted: true, coefficient: '2.5' },
        { subjectId: 'en', counted: true, coefficient: '1.5' },
        { subjectId: 'ma', counted: true, coefficient: '3' },
      ],
      confirmedWithdrawals: [],
    });
    expect(await screen.findByTestId('level-subjects-saved')).toBeInTheDocument();
    // What the server answered is now what is saved.
    expect(screen.queryByTestId('unsaved-bar')).not.toBeInTheDocument();
    expect(field('Arabe')).toHaveValue('4');
  });

  it('a wrong number: said on its line, named in the bar with a way to it, nothing sent', async () => {
    const user = userEvent.setup();
    show();
    await retype(user, 'Anglais', '25');
    expect(field('Anglais')).toHaveAttribute('aria-invalid', 'true');
    expect(field('Anglais')).toHaveAccessibleDescription(
      'Un nombre de 0,01 à 20, deux décimales au plus.',
    );
    screen.getByTestId('level-subjects-undo').focus();
    await user.click(screen.getByTestId('fix-link'));
    expect(field('Anglais')).toHaveFocus();
    await user.click(screen.getByTestId('level-subjects-save'));
    expect(actions.save).not.toHaveBeenCalled();
    expect(field('Anglais')).toHaveValue('25');
  });

  it('an empty coefficient can be saved: the level is to complete', async () => {
    const user = userEvent.setup();
    actions.save.mockResolvedValue({ ok: true, data: LEVEL });
    show();
    await retype(user, 'Arabe', '');
    expect(screen.getByTestId('fact-state')).toHaveTextContent('À compléter : 1 coefficient');
    await user.click(screen.getByTestId('level-subjects-save'));
    expect(sent().subjects[0]).toEqual({ subjectId: 'ar', counted: true, coefficient: null });
  });

  it('a subject that does not count has no coefficient, and gets it back when ticked again', async () => {
    const user = userEvent.setup();
    show();
    await user.click(row('Arabe').getByRole('checkbox'));
    expect(row('Arabe').queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByTestId('fact-total')).toHaveTextContent('4,5');
    await user.click(row('Arabe').getByRole('checkbox'));
    expect(field('Arabe')).toHaveValue('4');
    expect(screen.queryByTestId('unsaved-bar')).not.toBeInTheDocument();
  });

  it('the order changes with buttons; the focus follows and the place is said', async () => {
    const user = userEvent.setup();
    show();
    expect(screen.getByRole('button', { name: 'Monter Arabe' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Monter Mathématiques' }));
    expect(screen.getByRole('button', { name: 'Monter Mathématiques' })).toHaveFocus();
    expect(screen.getByText('Mathématiques : place 2 sur 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Monter Mathématiques' }));
    // First now: "Monter" stops working, so the focus goes to "Descendre".
    expect(screen.getByRole('button', { name: 'Descendre Mathématiques' })).toHaveFocus();
    expect(screen.getByTestId('unsaved-bar')).toHaveTextContent('1 changement non enregistré');
  });

  it('nobody has it: crossed out until the save, and it can be put back', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: 'Retirer Arabe' }));
    expect(row('Arabe').getByText('Retirée à l’enregistrement')).toBeInTheDocument();
    expect(screen.getByTestId('fact-count')).toHaveTextContent('2');
    expect(actions.teachersOf).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Remettre Arabe' }));
    expect(screen.queryByTestId('unsaved-bar')).not.toBeInTheDocument();
  });

  it('teachers have it: they are named first, then the removal is confirmed by id (AC-11)', async () => {
    const user = userEvent.setup();
    actions.teachersOf.mockResolvedValue({
      ok: true,
      data: [
        { userId: 'u1', displayName: 'Leïla T.', email: 'l@x.tn', classNames: ['7B1', '7B2'] },
        { userId: 'u2', displayName: null, email: 'n@x.tn', classNames: ['7B1'] },
      ],
    });
    actions.save.mockResolvedValue({ ok: true, data: LEVEL });
    show();
    await user.click(screen.getByRole('button', { name: 'Retirer Anglais' }));
    const dialog = await screen.findByTestId('withdraw-dialog');
    expect(await within(dialog).findByTestId('withdraw-teachers')).toHaveTextContent(
      'Leïla T. (7B1, 7B2)n@x.tn (7B1)',
    );
    expect(actions.teachersOf).toHaveBeenCalledWith(TENANT, path, 'ls-en');
    await user.click(within(dialog).getByTestId('withdraw-dialog-confirm'));
    await user.click(screen.getByTestId('level-subjects-save'));
    expect(sent().subjects.map((s: { subjectId: string }) => s.subjectId)).toEqual(['ar', 'ma']);
    expect(sent().confirmedWithdrawals).toEqual(['ls-en']);
  });

  it('a teacher received it in the meantime: it comes back, with the reason', async () => {
    const user = userEvent.setup();
    const now = { ...LEVEL, subjects: [line('ar', ARABIC, '4', 1), ...LEVEL.subjects.slice(1)] };
    actions.save.mockResolvedValue({ ok: false, code: 'subject.inUse' });
    actions.read.mockResolvedValue({ ok: true, data: now });
    show();
    await retype(user, 'Mathématiques', '5');
    await user.click(screen.getByRole('button', { name: 'Retirer Arabe' }));
    await user.click(screen.getByTestId('level-subjects-save'));
    expect(await screen.findByTestId('level-subjects-error')).toHaveTextContent(
      'Un enseignant vient de recevoir une matière que vous retirez.',
    );
    expect(field('Arabe')).toHaveValue('4');
    expect(field('Mathématiques')).toHaveValue('5');
  });

  describe('somebody else saved (AC-10)', () => {
    const theirs: LevelSubjects = {
      ...LEVEL,
      version: 6,
      subjects: [line('ar', ARABIC, '2'), ...LEVEL.subjects.slice(1)],
    };
    const conflict = async () => {
      const user = userEvent.setup();
      actions.save.mockResolvedValueOnce({ ok: false, code: 'resource.conflict' });
      actions.read.mockResolvedValue({ ok: true, data: theirs });
      show();
      await retype(user, 'Arabe', '3');
      await user.click(screen.getByTestId('level-subjects-save'));
      return { user, dialog: within(await screen.findByTestId('conflict-dialog')) };
    };

    it('shows both values, and goes on with mine on the new version', async () => {
      const { user, dialog } = await conflict();
      expect(dialog.getByTestId('conflict-row')).toHaveTextContent('Arabe23');
      await user.click(dialog.getByTestId('conflict-mine'));
      expect(field('Arabe')).toHaveValue('3');
      actions.save.mockResolvedValue({ ok: true, data: { ...theirs, version: 7 } });
      await user.click(screen.getByTestId('level-subjects-save'));
      await waitFor(() => expect(actions.save).toHaveBeenCalledTimes(2));
      expect(actions.save.mock.calls[1][2].version).toBe(6);
    });

    it('or keeps what is saved', async () => {
      const { user, dialog } = await conflict();
      await user.click(dialog.getByTestId('conflict-saved'));
      expect(field('Arabe')).toHaveValue('2');
      expect(screen.queryByTestId('unsaved-bar')).not.toBeInTheDocument();
    });

    it('a teacher received what I remove: it comes back with the reason (AC-11)', async () => {
      const user = userEvent.setup();
      actions.save.mockResolvedValueOnce({ ok: false, code: 'resource.conflict' });
      actions.read.mockResolvedValue({
        ok: true,
        data: { ...theirs, subjects: [line('ar', ARABIC, '2', 1), ...LEVEL.subjects.slice(1)] },
      });
      show();
      await user.click(screen.getByRole('button', { name: 'Retirer Arabe' }));
      await retype(user, 'Mathématiques', '5');
      await user.click(screen.getByTestId('level-subjects-save'));
      await user.click(await screen.findByTestId('conflict-mine'));
      expect(await screen.findByTestId('level-subjects-error')).toHaveTextContent(
        'Un enseignant vient de recevoir une matière que vous retirez.',
      );
      expect(field('Arabe')).toHaveValue('4');
      actions.save.mockResolvedValue({ ok: true, data: { ...theirs, version: 7 } });
      await user.click(screen.getByTestId('level-subjects-save'));
      await waitFor(() => expect(actions.save).toHaveBeenCalledTimes(2));
      expect(actions.save.mock.calls[1][2].confirmedWithdrawals).toEqual([]);
    });
  });

  it('adds a subject of the school, found without its accent', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByTestId('add-subject'));
    const dialog = within(await screen.findByTestId('add-subject-dialog'));
    expect(dialog.getAllByTestId('add-subject-choice')).toHaveLength(1);
    await user.type(dialog.getByRole('searchbox'), 'EDUCATION');
    await user.click(dialog.getByRole('button', { name: 'Ajouter Éducation musicale' }));
    expect(field('Éducation musicale')).toHaveValue('');
    expect(screen.getByTestId('unsaved-bar')).toBeInTheDocument();
    expect(actions.create).not.toHaveBeenCalled();
  });

  it('creates one: a name taken is said on its field, then the subject joins the level', async () => {
    const user = userEvent.setup();
    actions.create.mockResolvedValueOnce({
      ok: false,
      code: 'subject.duplicateName',
      fieldErrors: { nameAr: 'subject.duplicateName' },
    });
    show();
    await user.click(screen.getByTestId('add-subject'));
    const dialog = within(await screen.findByTestId('add-subject-dialog'));
    await user.type(dialog.getByRole('searchbox'), 'Robotique');
    await user.click(dialog.getByTestId('add-subject-new'));
    expect(dialog.getByLabelText('Nom en français')).toHaveValue('Robotique');
    await user.type(dialog.getByLabelText('Nom en arabe'), 'الروبوتيك');
    await user.click(dialog.getByRole('checkbox'));
    await user.click(dialog.getByTestId('add-subject-submit'));
    expect(await dialog.findByText('Ce nom existe déjà dans l’école.')).toBeInTheDocument();
    const created = { id: 'ro', ...names('Robotique', 'الروبوتيك'), version: 0 };
    actions.create.mockResolvedValue({ ok: true, data: created });
    await user.click(dialog.getByTestId('add-subject-submit'));
    await waitFor(() => expect(screen.getAllByTestId('level-subject')).toHaveLength(4));
    expect(row('Robotique').getByText('Ne compte pas')).toBeInTheDocument();
    expect(screen.queryByTestId('add-subject-dialog')).not.toBeInTheDocument();
  });

  it('creating a subject does not save what is typed in the level', async () => {
    const user = userEvent.setup();
    const created = { id: 'ro', ...names('Robotique', 'الروبوتيك'), version: 0 };
    actions.create.mockResolvedValue({ ok: true, data: created });
    actions.save.mockResolvedValue({ ok: true, data: LEVEL });
    show();
    await retype(user, 'Arabe', '2');
    await user.click(screen.getByTestId('add-subject'));
    await user.click(await screen.findByTestId('add-subject-new'));
    await user.click(screen.getByTestId('add-subject-submit'));
    await waitFor(() => expect(actions.create).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByTestId('add-subject-dialog')).not.toBeInTheDocument());
    expect(actions.save).not.toHaveBeenCalled();
    expect(field('Robotique')).toBeInTheDocument();
    expect(field('Arabe')).toHaveValue('2');
  });

  it('"Annuler" after a new name drops what is typed, not the name', async () => {
    const user = userEvent.setup();
    actions.rename.mockResolvedValue({
      ok: true,
      data: { id: 'ar', ...names('Langue arabe', 'العربية'), version: 1 },
    });
    show();
    await user.click(screen.getByRole('button', { name: 'Changer le nom : Arabe' }));
    await user.click(await screen.findByTestId('rename-subject-submit'));
    await waitFor(() => expect(field('Langue arabe')).toBeInTheDocument());
    await retype(user, 'Langue arabe', '2');
    await user.click(screen.getByTestId('level-subjects-undo'));
    expect(field('Langue arabe')).toHaveValue('4');
  });

  it('renames at once, without touching what is typed (AC-6)', async () => {
    const user = userEvent.setup();
    actions.rename.mockResolvedValue({
      ok: true,
      data: { id: 'ar', ...names('Langue arabe', 'اللغة العربية'), version: 1 },
    });
    show();
    await retype(user, 'Arabe', '2');
    await user.click(screen.getByRole('button', { name: 'Changer le nom : Arabe' }));
    const dialog = within(await screen.findByTestId('rename-subject-dialog'));
    await user.clear(dialog.getByLabelText('Nom en français'));
    await user.type(dialog.getByLabelText('Nom en français'), 'Langue arabe');
    await user.click(dialog.getByTestId('rename-subject-submit'));
    expect(actions.rename).toHaveBeenCalledWith(TENANT, 'e1', {
      id: 'ar',
      version: 0,
      nameFr: 'Langue arabe',
      nameAr: 'العربية',
    });
    await waitFor(() => expect(field('Langue arabe')).toHaveValue('2'));
    expect(actions.save).not.toHaveBeenCalled();
  });

  it('read only: values, no field and no button', () => {
    show(LEVEL, 'ended');
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getAllByTestId('level-subject')[1]).toHaveTextContent('Oui1,5');
  });
});
