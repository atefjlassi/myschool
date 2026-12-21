import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import catalog from '../../../e2e/stub/catalog.json';
import { renderWithIntl } from '../../../test/intl';
import { ClassGenerator } from './ClassGenerator';
import { DocumentHeaderPreview } from './DocumentHeaderPreview';
import { InUseDialog } from '@/components/InUseDialog';
import { LevelsPicker } from './LevelsPicker';
import { stepperGroups } from './steps';
import type { Catalog, OfferedLevel, SetupProgress } from './types';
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
    expect(current).toHaveTextContent(locale === 'ar' ? 'المستويات والشعب' : 'Niveaux et sections');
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
          actions={{ save: vi.fn(), deactivate: vi.fn(), update: vi.fn() }}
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
        actions={{ save, deactivate: vi.fn(), update: vi.fn() }}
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
        actions={{ save, deactivate: vi.fn(), update: vi.fn() }}
      />,
    );
    await user.click(screen.getByTestId('level-check-PREPARATORY_9'));
    await user.click(screen.getByTestId('wizard-next'));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith(`/setup/${E1}/classes`));
    expect(save.mock.calls[0][0]).toMatchObject({
      tenantId: TENANT,
      mode: 'wizard',
      unchanged: false,
      selection: {
        levels: [
          { catalogLevelId: L.PREPARATORY_7.id, catalogSectionIds: [] },
          { catalogLevelId: L.PREPARATORY_8.id, catalogSectionIds: [] },
        ],
      },
    });
  });

  it('in use (AC-8): the dialog deactivates the level (PATCH) and saves again keeping it', async () => {
    const level7 = offered(L.PREPARATORY_7, '0193b1c2-7a00-7000-8000-000000000710');
    const save = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, code: 'offeredLevel.inUse', inUse: [level7.id] })
      .mockResolvedValueOnce({ ok: true });
    const deactivate = vi.fn().mockResolvedValue({ ok: true });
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
        actions={{ save, deactivate, update: vi.fn() }}
      />,
    );
    await user.click(screen.getByTestId('level-check-PREPARATORY_7'));
    await user.click(screen.getByTestId('settings-save'));
    const dialog = await screen.findByTestId('in-use-dialog');
    expect(dialog).toHaveTextContent('7ème année de base');
    // The dialog can open while the first save is still pending (button disabled): a click then is
    // lost under a loaded parallel run. Wait until it is enabled.
    const deactivateButton = within(dialog).getByTestId('in-use-deactivate');
    await waitFor(() => expect(deactivateButton).toBeEnabled());
    await user.click(deactivateButton);
    await waitFor(() => expect(deactivate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(deactivate.mock.calls[0][0].levels).toEqual([{ id: level7.id, version: 0 }]);
    expect(save.mock.calls[1][0]).toMatchObject({
      unchanged: true, // PATCH deactivated it; the PUT is skipped (nothing else changed)
    });
  });

  it('a ticked deactivated level shows "Désactivé" and reactivates by PATCH only', async () => {
    const level7 = {
      ...offered(L.PREPARATORY_7, '0193b1c2-7a00-7000-8000-000000000710'),
      active: false,
      version: 4,
    };
    const save = vi.fn();
    const update = vi.fn().mockResolvedValue({ ok: true });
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
        actions={{ save, deactivate: vi.fn(), update }}
      />,
      'ar',
    );
    const row = screen.getByTestId('level-PREPARATORY_7');
    expect(within(row).getByTestId('badge-inactive')).toHaveTextContent('معطّل');
    await user.click(within(row).getByTestId('reactivate-7B'));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({
        tenantId: TENANT,
        establishmentId: E1,
        academicYearId: YEAR,
        offeredLevelId: level7.id,
        patch: { version: 4, active: true },
      }),
    );
    expect(save).not.toHaveBeenCalled();
  });
});

describe('ClassGenerator (AC-7)', () => {
  const levels = [
    offered(L.PREPARATORY_7, '0193b1c2-7a00-7000-8000-000000000710'),
    offered(L.PREPARATORY_8, '0193b1c2-7a00-7000-8000-000000000711'),
  ];

  it.each(['fr', 'ar'] as const)(
    '%s: generates editable names from the pattern',
    async (locale) => {
      const user = userEvent.setup();
      renderWithIntl(
        <ClassGenerator
          tenantId={TENANT}
          mode="wizard"
          establishmentId={E1}
          academicYearId={YEAR}
          levels={levels}
          existing={[]}
          action={vi.fn()}
        />,
        locale,
      );
      await user.clear(screen.getByTestId('generator-count-7B'));
      await user.type(screen.getByTestId('generator-count-7B'), '3');
      await user.clear(screen.getByTestId('generator-pattern-8B'));
      await user.type(screen.getByTestId('generator-pattern-8B'), '{{code}{{letter}');
      await user.click(screen.getByTestId('generate-classes'));
      const names = screen
        .getAllByTestId(/^generated-name-\d+$/)
        .map((i) => (i as HTMLInputElement).value);
      expect(names).toEqual(['7B1', '7B2', '7B3', '8BA']);
    },
  );

  it('flags duplicates, then posts the batch; API field errors land on the rows', async () => {
    const action = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        code: 'class.duplicateName',
        fieldErrors: { 'classes[0].name': 'class.duplicateName' },
      })
      .mockResolvedValueOnce({ ok: true, next: `/setup/${E1}/services` });
    const user = userEvent.setup();
    renderWithIntl(
      <ClassGenerator
        tenantId={TENANT}
        mode="wizard"
        establishmentId={E1}
        academicYearId={YEAR}
        levels={levels}
        existing={[]}
        action={action}
      />,
    );
    await user.click(screen.getByTestId('generate-classes'));
    await user.clear(screen.getByTestId('generated-name-1'));
    await user.type(screen.getByTestId('generated-name-1'), '7b1');
    expect(screen.getByTestId('generated-name-error-1')).toHaveTextContent(
      'Ce nom est déjà utilisé.',
    );
    await user.click(screen.getByTestId('wizard-next'));
    expect(await screen.findByTestId('classes-error')).toHaveTextContent('existent déjà');
    expect(screen.getByTestId('generated-name-error-0')).toBeVisible();
    await user.clear(screen.getByTestId('generated-name-1'));
    await user.type(screen.getByTestId('generated-name-1'), '8B1');
    await user.click(screen.getByTestId('wizard-next'));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith(`/setup/${E1}/services`));
    expect(action.mock.calls[1][0].rows).toEqual([
      { offeredLevelId: levels[0].id, name: '7B1', capacity: '' },
      { offeredLevelId: levels[1].id, name: '8B1', capacity: '' },
    ]);
  });

  it('a pattern without counter for several classes is refused', async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <ClassGenerator
        tenantId={TENANT}
        mode="settings"
        establishmentId={E1}
        academicYearId={YEAR}
        levels={levels}
        existing={[]}
        action={vi.fn()}
      />,
    );
    await user.clear(screen.getByTestId('generator-count-7B'));
    await user.type(screen.getByTestId('generator-count-7B'), '2');
    await user.clear(screen.getByTestId('generator-pattern-7B'));
    await user.type(screen.getByTestId('generator-pattern-7B'), 'A');
    await user.click(screen.getByTestId('generate-classes'));
    expect(screen.getByTestId('generator-error-7B')).toHaveTextContent('{n}');
    expect(screen.queryByTestId('generated-classes')).toBeNull();
  });
});
