import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import catalog from '../../../e2e/stub/catalog.json';
import { choose } from '../../../test/choose';
import { renderWithIntl } from '../../../test/intl';
import { AcademicYearForm } from './AcademicYearForm';
import { ClassPlanner } from './ClassPlanner';
import { ClassTable } from './ClassTable';
import { DocumentHeaderPreview } from './DocumentHeaderPreview';
import { InUseDialog } from '@/components/InUseDialog';
import { LevelsPicker } from './LevelsPicker';
import { OrganizationProfileForm } from './OrganizationProfileForm';
import { ResumeSetupCard } from './ResumeSetupCard';
import { ServicesChecklist } from './ServicesChecklist';
import { SetupSummary } from './SetupSummary';
import { stepperGroups } from './steps';
import type {
  AcademicYear,
  Catalog,
  OfferedLevel,
  SchoolClass,
  SchoolService,
  SetupProgress,
} from './types';
import { WizardStepper } from './WizardStepper';

const nav = vi.hoisted(() => ({
  pathname: '/setup/organization',
  push: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn() }),
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  sessionStorage.clear();
  nav.push.mockReset();
  nav.refresh.mockReset();
});

const TENANT = '0193b1c2-7a00-7000-8000-00000000000d';
const E1 = '0193b1c2-7a00-7000-8000-000000000501';
const YEAR = '0193b1c2-7a00-7000-8000-000000000601';
const CATALOG = catalog as Catalog;
const L = Object.fromEntries(CATALOG.cycles.flatMap((c) => c.levels).map((l) => [l.code, l]));

const progress: SetupProgress = {
  completed: false,
  nextStep: { step: 'ORGANIZATION', establishmentId: null },
  organizationSteps: [
    { step: 'ORGANIZATION', completedAt: null },
    { step: 'ESTABLISHMENTS', completedAt: null },
    { step: 'DONE', completedAt: null },
  ],
  establishments: [
    {
      establishmentId: E1,
      nameFr: 'École A',
      nameAr: 'مدرسة أ',
      steps: [
        { step: 'ACADEMIC_YEAR', completedAt: '2026-12-17T10:00:00Z' },
        { step: 'LEVELS', completedAt: null },
        { step: 'CLASSES', completedAt: null },
        { step: 'SERVICES', completedAt: null },
      ],
    },
  ],
};

describe('WizardStepper (design §8.2)', () => {
  it.each(['fr', 'ar'] as const)('%s: marks the current step and completed ones', (locale) => {
    nav.pathname = `/setup/${E1}/levels`;
    renderWithIntl(<WizardStepper groups={stepperGroups(progress)} />, locale);
    const current = screen.getByTestId(`step-LEVELS-${E1}`);
    expect(current).toHaveAttribute('aria-current', 'step');
    expect(screen.getByTestId(`step-ACADEMIC_YEAR-${E1}`)).toHaveAttribute(
      'data-state',
      'completed',
    );
    expect(screen.getByTestId('step-ORGANIZATION')).toHaveAttribute('data-state', 'pending');
    expect(current).toHaveTextContent(locale === 'ar' ? 'المستويات' : 'Niveaux');
    expect(screen.getByTestId(`stepper-establishment-${E1}`)).toHaveTextContent(
      locale === 'ar' ? 'مدرسة أ' : 'École A',
    );
    expect(screen.getByTestId('root')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
  });
});

describe('DocumentHeaderPreview (AC-2, design §8.4)', () => {
  it.each(['fr', 'ar'] as const)(
    '%s: FR block LTR and AR block RTL; missing AR flagged',
    (locale) => {
      renderWithIntl(
        <DocumentHeaderPreview
          data={{
            organizationNameFr: 'École Ennakhil',
            organizationNameAr: null,
            nameFr: 'École Ennakhil — Primaire',
            nameAr: '',
            phone: '+21671000000',
          }}
        />,
        locale,
      );
      expect(screen.getByTestId('preview-fr')).toHaveAttribute('dir', 'ltr');
      expect(screen.getByTestId('preview-fr')).toHaveTextContent('École Ennakhil — Primaire');
      const ar = screen.getByTestId('preview-ar');
      expect(ar).toHaveAttribute('dir', 'rtl');
      expect(
        within(ar).getAllByText(
          locale === 'ar' ? 'الاسم بالعربية غير موجود' : 'Nom arabe manquant',
        ),
      ).toHaveLength(2);
    },
  );
});

describe('InUseDialog (AC-8)', () => {
  it('names what is in use and offers deactivation', async () => {
    const onDeactivate = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(
      <InUseDialog
        open
        names={['7ème année de base']}
        pending={false}
        onDeactivate={onDeactivate}
        onCancel={vi.fn()}
      />,
      'ar',
    );
    const dialog = await screen.findByTestId('in-use-dialog');
    expect(within(dialog).getByTestId('in-use-names')).toHaveTextContent('7ème année de base');
    await user.click(within(dialog).getByTestId('in-use-deactivate'));
    expect(onDeactivate).toHaveBeenCalled();
  });
});

function offered(level: (typeof L)[string], id: string): OfferedLevel {
  return {
    id,
    academicYearId: YEAR,
    catalogLevelId: level.id,
    catalogSectionId: null,
    catalogVersion: 1,
    labelFr: level.labelFr,
    labelAr: level.labelAr,
    shortCode: level.shortCode,
    sortOrder: 1,
    active: true,
    version: 0,
  };
}

describe('LevelsPicker (AC-5, AC-6)', () => {
  it.each(['fr', 'ar'] as const)(
    '%s: pre-ticks the levels of the establishment cycles; other cycles collapsed',
    (locale) => {
      renderWithIntl(
        <LevelsPicker
          tenantId={TENANT}
          mode="wizard"
          establishmentId={E1}
          academicYearId={YEAR}
          catalog={CATALOG}
          cycles={['PREPARATORY', 'SECONDARY']}
          offered={[]}
          classCounts={{}}
          action={vi.fn()}
        />,
        locale,
      );
      expect(screen.getByTestId('level-check-PREPARATORY_7')).toBeChecked();
      expect(screen.getByTestId('level-check-SECONDARY_3')).toBeChecked();
      expect(screen.getByTestId('level-check-PRIMARY_1')).not.toBeChecked();
      expect(screen.getByTestId('other-cycle-PRIMARY')).not.toHaveAttribute('open');
      expect(screen.getByTestId('level-PREPARATORY_7')).toHaveTextContent(
        locale === 'ar' ? 'السنة السابعة أساسي' : '7ème année de base',
      );
    },
  );

  it('a ticked section level without section shows sectionRequired; nothing is sent', async () => {
    const save = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(
      <LevelsPicker
        tenantId={TENANT}
        mode="wizard"
        establishmentId={E1}
        academicYearId={YEAR}
        catalog={CATALOG}
        cycles={['SECONDARY']}
        offered={[]}
        classCounts={{}}
        action={save}
      />,
    );
    await user.click(screen.getByTestId('level-check-SECONDARY_2'));
    await user.click(screen.getByTestId('level-check-SECONDARY_4'));
    await user.click(screen.getByTestId('wizard-next'));
    expect(await screen.findByTestId('level-error-SECONDARY_3')).toHaveTextContent(
      'Choisissez au moins une section.',
    );
    expect(screen.getByTestId('level-check-SECONDARY_3')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('levels-field-errors')).toBeVisible();
    expect(save).not.toHaveBeenCalled();
  });

  it('sends the selection and moves to the next step', async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, next: `/setup/${E1}/classes` });
    const user = userEvent.setup();
    renderWithIntl(
      <LevelsPicker
        tenantId={TENANT}
        mode="wizard"
        establishmentId={E1}
        academicYearId={YEAR}
        catalog={CATALOG}
        cycles={['PREPARATORY']}
        offered={[]}
        classCounts={{}}
        action={save}
      />,
    );
    await user.click(screen.getByTestId('level-check-PREPARATORY_9'));
    await user.click(screen.getByTestId('wizard-next'));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith(`/setup/${E1}/classes`));
    expect(save.mock.calls[0][0]).toMatchObject({
      tenantId: TENANT,
      mode: 'wizard',
      selectionChanged: true,
      deactivate: [],
      codes: [],
      selection: {
        levels: [
          { catalogLevelId: L.PREPARATORY_7.id, catalogSectionIds: [] },
          { catalogLevelId: L.PREPARATORY_8.id, catalogSectionIds: [] },
        ],
      },
    });
  });

  it('AC-8a: unticking a level with classes asks first, then deactivates it', async () => {
    const level7 = offered(L.PREPARATORY_7, '0193b1c2-7a00-7000-8000-000000000710');
    const save = vi.fn().mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderWithIntl(
      <LevelsPicker
        tenantId={TENANT}
        mode="settings"
        establishmentId={E1}
        academicYearId={YEAR}
        catalog={CATALOG}
        cycles={['PREPARATORY']}
        offered={[level7]}
        classCounts={{ [level7.id]: 3 }}
        action={save}
      />,
    );
    await user.click(screen.getByTestId('level-check-PREPARATORY_7'));
    await user.click(screen.getByTestId('settings-save'));
    const dialog = await screen.findByTestId('in-use-dialog');
    expect(dialog).toHaveTextContent('7ème année de base');
    expect(dialog).toHaveTextContent('3 classes seront désactivées.');
    expect(save).not.toHaveBeenCalled();
    await user.click(within(dialog).getByTestId('in-use-deactivate'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0]).toMatchObject({
      selectionChanged: false,
      deactivate: [{ id: level7.id, version: 0 }],
      activate: [],
    });
  });

  it('F-201: a level without classes goes with its subjects, after a question', async () => {
    const level7 = offered(L.PREPARATORY_7, '0193b1c2-7a00-7000-8000-000000000710');
    const save = vi.fn().mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderWithIntl(
      <LevelsPicker
        tenantId={TENANT}
        mode="settings"
        establishmentId={E1}
        academicYearId={YEAR}
        catalog={CATALOG}
        cycles={['PREPARATORY']}
        offered={[level7]}
        classCounts={{}}
        subjectCounts={{ [level7.id]: 16 }}
        action={save}
      />,
    );
    await user.click(screen.getByTestId('level-check-PREPARATORY_7'));
    await user.click(screen.getByTestId('settings-save'));
    const dialog = await screen.findByTestId('in-use-dialog');
    expect(dialog).toHaveTextContent('Retirer ce niveau ?');
    expect(dialog).toHaveTextContent('avec leurs matières et leurs coefficients (16)');
    expect(save).not.toHaveBeenCalled();
    await user.click(within(dialog).getByTestId('in-use-deactivate'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  });

  describe('save in the row (IMP-003)', () => {
    const level7 = offered(L.PREPARATORY_7, '0193b1c2-7a00-7000-8000-000000000710');
    const level8 = offered(L.PREPARATORY_8, '0193b1c2-7a00-7000-8000-000000000711');
    const show = (save = vi.fn().mockResolvedValue({ ok: true }), locale: 'fr' | 'ar' = 'fr') => {
      renderWithIntl(
        <LevelsPicker
          tenantId={TENANT}
          mode="settings"
          establishmentId={E1}
          academicYearId={YEAR}
          catalog={CATALOG}
          cycles={['PREPARATORY']}
          offered={[level7, level8]}
          classCounts={{ [level8.id]: 2 }}
          action={save}
        />,
        locale,
      );
      return save;
    };

    it('one row is saved without what is not saved in another one, which stays on the screen', async () => {
      const user = userEvent.setup();
      const save = show();
      expect(screen.queryByTestId('unsaved-bar')).toBeNull();
      await user.clear(screen.getByTestId('code-PREPARATORY_7'));
      await user.type(screen.getByTestId('code-PREPARATORY_7'), '7E');
      await user.click(screen.getByTestId('level-check-PREPARATORY_8'));
      expect(screen.getByTestId('unsaved-bar')).toHaveTextContent('2 changements non enregistrés');
      expect(
        within(screen.getByTestId('level-PREPARATORY_7')).getByTestId('row-unsaved'),
      ).toBeVisible();

      await user.click(screen.getByTestId('row-PREPARATORY_7-save'));

      await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
      expect(save.mock.calls[0][0]).toMatchObject({
        selectionChanged: false,
        deactivate: [],
        codes: [{ catalogLevelId: L.PREPARATORY_7.id, catalogSectionId: null, shortCode: '7E' }],
      });
      expect(screen.getByTestId('level-check-PREPARATORY_8')).not.toBeChecked();
    });

    it('a row that has classes asks first; "Annuler" gives the row back as it was', async () => {
      const user = userEvent.setup();
      const save = show(undefined, 'ar');
      await user.click(screen.getByTestId('level-check-PREPARATORY_8'));
      await user.click(screen.getByTestId('row-PREPARATORY_8-save'));
      const dialog = await screen.findByTestId('in-use-dialog');
      expect(save).not.toHaveBeenCalled();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
      await user.click(screen.getByTestId('row-PREPARATORY_8-undo'));
      expect(screen.getByTestId('level-check-PREPARATORY_8')).toBeChecked();
      expect(screen.queryByTestId('unsaved-bar')).toBeNull();
    });

    it('leaving with something not saved asks', async () => {
      const user = userEvent.setup();
      show();
      await user.click(screen.getByTestId('level-check-PREPARATORY_8'));
      const link = document.createElement('a');
      link.href = '#elsewhere';
      document.body.append(link);
      await user.click(link);
      expect(await screen.findByTestId('leave-page')).toHaveTextContent(
        'Quitter sans enregistrer ?',
      );
      await user.click(screen.getByTestId('leave-page-confirm'));
      expect(screen.getByTestId('level-check-PREPARATORY_8')).toBeChecked();
      link.remove();
    });
  });

  it('a deactivated level is unticked with its badge; ticking it again reactivates it', async () => {
    const level7 = {
      ...offered(L.PREPARATORY_7, '0193b1c2-7a00-7000-8000-000000000710'),
      active: false,
      version: 4,
    };
    const save = vi.fn().mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderWithIntl(
      <LevelsPicker
        tenantId={TENANT}
        mode="settings"
        establishmentId={E1}
        academicYearId={YEAR}
        catalog={CATALOG}
        cycles={['PREPARATORY']}
        offered={[level7]}
        classCounts={{}}
        action={save}
      />,
      'ar',
    );
    const row = screen.getByTestId('level-PREPARATORY_7');
    expect(within(row).getByTestId('badge-inactive')).toHaveTextContent('معطّل');
    const check = screen.getByTestId('level-check-PREPARATORY_7');
    expect(check).not.toBeChecked();
    await user.click(check);
    await user.clear(screen.getByTestId('code-PREPARATORY_7'));
    await user.type(screen.getByTestId('code-PREPARATORY_7'), '7E');
    await user.click(screen.getByTestId('settings-save'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0]).toMatchObject({
      activate: [level7.id],
      codes: [{ catalogLevelId: L.PREPARATORY_7.id, catalogSectionId: null, shortCode: '7E' }],
    });
  });
});

describe('AcademicYearForm (AC-3a)', () => {
  const props = {
    tenantId: TENANT,
    mode: 'wizard' as const,
    establishmentId: E1,
    year: null,
    today: '2026-12-22',
    calendars: CATALOG.schoolYears ?? [],
  };
  const value = (id: string) => (document.getElementById(id) as HTMLInputElement).value;

  it('pre-fills the national calendar; an edited date can be put back', async () => {
    const user = userEvent.setup();
    renderWithIntl(<AcademicYearForm {...props} action={vi.fn()} />);
    expect(value('year-label')).toBe('2026-2027');
    expect(value('term-1-startDate')).toBe('28/12/2026');
    expect(screen.getByTestId('year-note')).toHaveTextContent('Les dates habituelles en Tunisie');
    expect(screen.queryByTestId('year-usual')).not.toBeInTheDocument();
    await user.clear(document.getElementById('term-1-startDate')!);
    await user.type(document.getElementById('term-1-startDate')!, '04012027');
    expect(value('term-1-startDate')).toBe('04/01/2027');
    await user.click(screen.getByTestId('year-usual'));
    expect(value('term-1-startDate')).toBe('28/12/2026');
  });

  it('starts from the establishment configured before', () => {
    const year = {
      id: YEAR,
      establishmentId: E1,
      label: '2026-2027',
      startDate: '2026-09-14',
      endDate: '2027-06-30',
      terms: CATALOG.schoolYears![0].terms.map((term, i) => ({ ...term, id: String(i) })),
      version: 0,
    } as unknown as AcademicYear;
    renderWithIntl(
      <AcademicYearForm
        {...props}
        source={{ nameFr: 'Collège', nameAr: 'إعدادية النصر', year }}
        action={vi.fn()}
      />,
      'ar',
    );
    expect(value('year-startDate')).toBe('14/09/2026');
    expect(screen.getByTestId('year-note')).toHaveTextContent('إعدادية النصر');
    expect(screen.getByTestId('year-usual')).toBeInTheDocument();
  });

  it('no published calendar: the terms stay empty and it says why', () => {
    renderWithIntl(<AcademicYearForm {...props} takenLabels={['2026-2027']} action={vi.fn()} />);
    expect(value('year-label')).toBe('2027-2028');
    expect(value('year-startDate')).toBe('15/09/2027');
    expect(value('term-0-startDate')).toBe('');
    expect(screen.getByTestId('year-note')).toHaveTextContent('2027-2028');
  });
});

describe('ClassPlanner (AC-7, AC-7a)', () => {
  const levels = [
    offered(L.PREPARATORY_7, '0193b1c2-7a00-7000-8000-000000000710'),
    offered(L.PREPARATORY_8, '0193b1c2-7a00-7000-8000-000000000711'),
  ];
  const props = {
    tenantId: TENANT,
    establishmentId: E1,
    academicYearId: YEAR,
    levels,
    existing: [] as SchoolClass[],
  };
  const names = () => screen.getAllByTestId('plan-class').map((c) => c.textContent);

  it.each(['fr', 'ar'] as const)(
    '%s: names and totals follow the numbers typed',
    async (locale) => {
      const user = userEvent.setup();
      renderWithIntl(<ClassPlanner {...props} action={vi.fn()} />, locale);
      expect(names()).toEqual(['7B1', '8B1']);
      await user.clear(screen.getByTestId('plan-count-7B'));
      await user.type(screen.getByTestId('plan-count-7B'), '3');
      await user.type(screen.getByTestId('plan-capacity-7B'), '30');
      expect(names()).toEqual(['7B1', '7B2', '7B3', '8B1']);
      expect(screen.getByTestId('plan-total')).toHaveTextContent(
        locale === 'fr' ? '4 classes · 90 places' : '4 أقسام · 90 مكانا',
      );
      expect(screen.getByTestId('wizard-next')).toHaveTextContent(
        locale === 'fr' ? 'Créer 4 classes et continuer' : 'إنشاء 4 أقسام والمتابعة',
      );
    },
  );

  it('numbering continues after the saved classes', () => {
    const saved = [
      { id: 'c1', offeredLevelId: levels[0].id, name: '7B1', active: true, version: 0 },
    ] as unknown as SchoolClass[];
    renderWithIntl(<ClassPlanner {...props} existing={saved} action={vi.fn()} />);
    expect(screen.getByTestId('plan-existing')).toHaveTextContent('7B1');
    expect(names()).toEqual(['8B1']);
  });

  it('flags duplicates, then posts every level at once; API errors land on the names', async () => {
    const action = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        code: 'class.duplicateName',
        fieldErrors: { 'classes[0].name': 'class.duplicateName' },
      })
      .mockResolvedValueOnce({ ok: true, next: `/setup/${E1}/services` });
    const user = userEvent.setup();
    renderWithIntl(<ClassPlanner {...props} action={action} />);
    await user.click(screen.getByTestId('plan-naming'));
    const second = await screen.findByTestId('plan-name-8B-0');
    await user.clear(second);
    await user.type(second, '7b1');
    expect(screen.getAllByTestId('plan-name-error')).toHaveLength(2);
    await user.click(screen.getByTestId('wizard-next'));
    expect(await screen.findByTestId('classes-error')).toHaveTextContent('existent déjà');
    await user.clear(second);
    await user.type(second, '8B-A');
    await user.click(screen.getByTestId('wizard-next'));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith(`/setup/${E1}/services`));
    expect(action.mock.calls[1][0].rows).toEqual([
      { offeredLevelId: levels[0].id, name: '7B1', capacity: '' },
      { offeredLevelId: levels[1].id, name: '8B-A', capacity: '' },
    ]);
  });

  it('a pattern without counter for several classes is refused, nothing sent', async () => {
    const action = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(<ClassPlanner {...props} action={action} />);
    await user.clear(screen.getByTestId('plan-count-7B'));
    await user.type(screen.getByTestId('plan-count-7B'), '2');
    await user.click(screen.getByTestId('plan-naming'));
    await choose(await screen.findByTestId('plan-pattern'), 'custom');
    await user.clear(screen.getByTestId('plan-custom'));
    await user.type(screen.getByTestId('plan-custom'), 'A');
    expect(screen.getByTestId('plan-error-7B')).toHaveTextContent('{n}');
    await user.click(screen.getByTestId('wizard-next'));
    expect(action).not.toHaveBeenCalled();
  });

  it('letters: 7BA, 7BB…', async () => {
    const user = userEvent.setup();
    renderWithIntl(<ClassPlanner {...props} action={vi.fn()} />);
    await user.click(screen.getByTestId('plan-naming'));
    await choose(await screen.findByTestId('plan-pattern'), '{code}{letter}');
    expect(screen.getByTestId('plan-name-7B-0')).toHaveValue('7BA');
  });
});

describe('ClassTable (AC-7, AC-8)', () => {
  const level7 = offered(L.PREPARATORY_7, '0193b1c2-7a00-7000-8000-000000000710');
  const level8 = {
    ...offered(L.PREPARATORY_8, '0193b1c2-7a00-7000-8000-000000000711'),
    active: false,
  };
  const klass = (id: string, name: string, levelId: string, active = true) =>
    ({
      id,
      name,
      offeredLevelId: levelId,
      capacity: 30,
      active,
      version: 2,
    }) as unknown as SchoolClass;
  const setup = (actions: Partial<React.ComponentProps<typeof ClassTable>['actions']> = {}) =>
    renderWithIntl(
      <ClassTable
        tenantId={TENANT}
        establishmentId={E1}
        academicYearId={YEAR}
        levels={[level7, level8]}
        classes={[klass('c1', '7B1', level7.id), klass('c2', '8B1', level8.id, false)]}
        actions={{ create: vi.fn(), update: vi.fn(), remove: vi.fn(), ...actions }}
      />,
    );

  it('groups by level; a closed level gets no new class', () => {
    setup();
    expect(within(screen.getByTestId('class-group-7B')).getByTestId('class-row')).toHaveTextContent(
      '7B1',
    );
    expect(screen.getAllByTestId('class-add')).toHaveLength(1);
    expect(screen.getByTestId('class-count')).toHaveTextContent('1 classe');
  });

  it('adds one class with the next name proposed', async () => {
    const create = vi.fn().mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    setup({ create });
    await user.click(screen.getByTestId('class-add'));
    const dialog = await screen.findByTestId('create-classes-dialog');
    expect(within(dialog).getByRole('textbox')).toHaveValue('7B2');
    await user.click(within(dialog).getByTestId('create-classes-submit'));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0]).toMatchObject({
      mode: 'settings',
      rows: [{ offeredLevelId: level7.id, name: '7B2', capacity: '' }],
    });
    expect(await screen.findByTestId('class-table-saved')).toBeInTheDocument();
  });

  it('a class in use is deactivated instead of deleted', async () => {
    const remove = vi.fn().mockResolvedValue({ ok: false, code: 'class.inUse' });
    const update = vi.fn().mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    setup({ remove, update });
    await user.click(screen.getAllByTestId('class-edit')[0]);
    await user.click(await screen.findByTestId('class-delete'));
    const dialog = await screen.findByTestId('in-use-dialog');
    const button = within(dialog).getByTestId('in-use-deactivate');
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0][0]).toMatchObject({
      schoolClassId: 'c1',
      patch: { version: 2, active: false },
    });
  });
});

describe('OrganizationProfileForm: the receipts (F-105 AC-51)', () => {
  const form = (taxId: string | null, mode: 'wizard' | 'settings', locale: 'fr' | 'ar' = 'fr') =>
    renderWithIntl(
      <OrganizationProfileForm
        profile={{ legalNameFr: 'Les Oliviers', phone: '+21671000000', taxId, version: 1 } as never}
        tenantId={TENANT}
        mode={mode}
        action={vi.fn()}
      />,
      locale,
    );

  it('warns in the settings until a tax ID is typed', async () => {
    const user = userEvent.setup();
    form(null, 'settings');
    expect(screen.getByTestId('warning-tax-id')).toHaveTextContent('la ligne n’est pas imprimée');
    await user.type(screen.getByLabelText(/Matricule fiscal/), '0000000/X/A/M/000');
    expect(screen.queryByTestId('warning-tax-id')).not.toBeInTheDocument();
  });

  it('in Arabic; not in the wizard', () => {
    const { unmount } = form(null, 'settings', 'ar');
    expect(screen.getByTestId('warning-tax-id')).toHaveTextContent('دون معرف جبائي');
    unmount();
    form(null, 'wizard');
    expect(screen.queryByTestId('warning-tax-id')).not.toBeInTheDocument();
  });
});

describe('ServicesChecklist (step 6)', () => {
  const canteen = {
    id: '0193b1c2-7a00-7000-8000-000000000801',
    type: 'CANTEEN',
    nameFr: 'Cantine',
    nameAr: 'المطعم المدرسي',
    active: true,
    version: 1,
  } as unknown as SchoolService;

  it('creates the ticked suggestions, deactivates the unticked service', async () => {
    const action = vi.fn().mockResolvedValue({ ok: true, next: '/setup/done' });
    const user = userEvent.setup();
    renderWithIntl(
      <ServicesChecklist
        tenantId={TENANT}
        establishmentId={E1}
        services={[canteen]}
        action={action}
      />,
      'ar',
    );
    expect(screen.getByTestId('service-check-CANTEEN')).toBeChecked();
    await user.click(screen.getByTestId('service-check-CANTEEN'));
    await user.click(screen.getByTestId('service-check-TRANSPORT'));
    await user.click(screen.getByTestId('wizard-next'));
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(action.mock.calls[0][0]).toMatchObject({
      rows: [{ type: 'TRANSPORT', nameFr: 'Transport', nameAr: 'النقل المدرسي' }],
      active: [{ id: canteen.id, version: 1, active: false }],
    });
  });

  it('an error on a typed service lands on its row, after the ticked ones', async () => {
    const action = vi.fn().mockResolvedValue({
      ok: false,
      fieldErrors: { 'services[1].nameFr': 'validation.required' },
    });
    const user = userEvent.setup();
    renderWithIntl(
      <ServicesChecklist tenantId={TENANT} establishmentId={E1} services={[]} action={action} />,
    );
    await user.click(screen.getByTestId('service-check-CLUB'));
    await user.click(screen.getByTestId('service-custom'));
    await user.click(screen.getByTestId('wizard-next'));
    expect(await screen.findByTestId('service-nameFr-error-0')).toHaveTextContent(
      'Ce champ est obligatoire.',
    );
  });
});

describe('leaving and finishing the wizard', () => {
  it.each(['fr', 'ar'] as const)('AC-1a: the home card says where the owner stopped (%s)', (l) => {
    renderWithIntl(
      <ResumeSetupCard progress={progress} next={{ step: 'LEVELS', establishmentId: E1 }} />,
      l,
    );
    const card = screen.getByTestId('resume-setup');
    expect(card).toHaveTextContent(l === 'fr' ? '1 étape faite sur 7.' : 'أُنجزت مرحلة واحدة من 7.');
    expect(card).toHaveTextContent(
      l === 'fr' ? 'Prochaine étape : Niveaux, École A.' : 'المرحلة القادمة: المستويات، مدرسة أ.',
    );
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '14');
    expect(screen.getByTestId('resume-setup-link')).toHaveAttribute('href', `/setup/${E1}/levels`);
  });

  it('the summary links the missing steps; a director cannot finish', () => {
    renderWithIntl(
      <SetupSummary
        tenantId={TENANT}
        progress={progress}
        rows={[{ establishmentId: E1, yearLabel: '2026-2027', levels: 3, classes: 8, services: 2 }]}
        documentGaps={['Raison sociale en arabe']}
        isOwner={false}
        action={vi.fn()}
      />,
    );
    expect(screen.getByTestId('summary-row')).toHaveTextContent('École A2026-2027382');
    expect(screen.getByTestId('missing-CLASSES')).toHaveAttribute('href', `/setup/${E1}/classes`);
    expect(screen.getByTestId('document-gaps')).toHaveTextContent('Raison sociale en arabe');
    expect(screen.queryByTestId('wizard-next')).not.toBeInTheDocument();
    expect(screen.getByTestId('setup-home')).toBeInTheDocument();
  });

  it('the owner cannot finish while steps are missing: the button goes on with the first one', () => {
    const props = { tenantId: TENANT, rows: [], documentGaps: [], isOwner: true, action: vi.fn() };
    const { unmount } = renderWithIntl(<SetupSummary {...props} progress={progress} />);
    expect(screen.getByTestId('setup-continue')).toHaveAttribute('href', '/setup/organization');
    expect(screen.queryByTestId('wizard-next')).not.toBeInTheDocument();
    unmount();
    const at = '2026-12-17T10:00:00Z';
    const ready: SetupProgress = {
      ...progress,
      organizationSteps: progress.organizationSteps.map((s) =>
        s.step === 'DONE' ? s : { ...s, completedAt: at },
      ),
      establishments: progress.establishments.map((e) => ({
        ...e,
        steps: e.steps.map((s) => ({ ...s, completedAt: at })),
      })),
    };
    renderWithIntl(<SetupSummary {...props} progress={ready} />);
    expect(screen.getByTestId('wizard-next')).toHaveTextContent('Terminer la configuration');
  });
});
