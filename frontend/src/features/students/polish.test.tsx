// UI polish pass: required markers, record header, tabs, secondary name lines, badge contrast.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test/intl';
import { Badge } from '@/components/ui/badge';
import { PersonName } from './components/bits';
import { FamilyDetailView } from './components/FamilyDetailView';
import { RegistrationForm } from './components/RegistrationForm';
import { StudentDetailView } from './components/StudentDetailView';
import type { FamilyDetail, FamilyLookupFamily, StudentDetail } from './types';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/students/new',
  useRouter: () => nav,
  Link: ({
    href,
    children,
    prefetch,
    ...rest
  }: {
    href: string;
    prefetch?: boolean;
    children: React.ReactNode;
  }) => (
    <a href={href} data-prefetch={prefetch === false ? 'false' : undefined} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  nav.push.mockReset();
  nav.refresh.mockReset();
});

const TENANT = '0193b1c2-7a00-7000-8000-00000000000a';
const E1 = {
  id: '0193b1c2-7a00-7000-8000-000000000501',
  nameFr: 'École Les Oliviers',
  nameAr: 'مدرسة الزياتين',
};
const E2 = {
  id: '0193b1c2-7a00-7000-8000-000000000502',
  nameFr: 'Lycée Les Oliviers',
  nameAr: 'معهد الزياتين',
};
const FAMILY = '0193b1c2-7a00-7000-8000-000000000a01';

const noopActions = {
  register: vi.fn(),
  addToFamily: vi.fn(),
};

function knownFamily(): FamilyLookupFamily {
  return {
    id: FAMILY,
    visible: true,
    guardians: [
      {
        lastNameFr: 'Ben Salah',
        firstNameFr: 'Mohamed',
        lastNameAr: 'بن صالح',
        firstNameAr: 'محمد',
        relationship: 'FATHER',
        primary: true,
        phone: '+21620000101',
      },
    ],
    children: [
      {
        inScope: true,
        id: '0193b1c2-7a00-7000-8000-000000000c01',
        matricule: '00001',
        status: 'ACTIVE',
        lastNameFr: 'Ben Salah',
        firstNameFr: 'Yassine',
        lastNameAr: 'بن صالح',
        firstNameAr: 'ياسين',
        establishment: E1,
      },
      {
        inScope: false,
        id: null,
        matricule: null,
        status: null,
        lastNameFr: 'Ben Salah',
        firstNameFr: 'Amine',
        lastNameAr: 'بن صالح',
        firstNameAr: 'أمين',
        establishment: E2,
      },
    ],
  };
}

function student(overrides: Partial<StudentDetail> = {}): StudentDetail {
  return {
    id: '0193b1c2-7a00-7000-8000-000000000c01',
    version: 2,
    matricule: '00001',
    lastNameFr: 'Ben Salah',
    firstNameFr: 'Yassine',
    lastNameAr: null,
    firstNameAr: null,
    birthDate: '2016-03-14',
    gender: 'MALE',
    notes: null,
    status: 'ACTIVE',
    archivedOn: null,
    archiveReason: null,
    establishment: E1,
    documentGaps: ['NAME_AR'],
    family: {
      id: FAMILY,
      version: 0,
      addressText: null,
      guardians: [
        {
          id: '0193b1c2-7a00-7000-8000-000000000b01',
          version: 0,
          lastNameFr: 'Ben Salah',
          firstNameFr: 'Mohamed',
          lastNameAr: 'بن صالح',
          firstNameAr: 'محمد',
          relationship: 'FATHER',
          phone: '+21620000101',
          email: null,
          primary: true,
          documentGaps: [],
        },
      ],
      siblings: knownFamily().children.slice(1),
    },
    allowedActions: ['EDIT', 'ARCHIVE', 'ADD_SIBLING'],
    createdAt: '2026-12-01T09:00:00Z',
    updatedAt: '2026-12-01T09:00:00Z',
    ...overrides,
  };
}

const studentActions = {
  update: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
  move: vi.fn(),
  changeEstablishment: vi.fn(),
  remove: vi.fn(),
};

const AR_STUDENT = { lastNameAr: 'بن صالح', firstNameAr: 'ياسين', documentGaps: [] as never[] };

function family(overrides: Partial<FamilyDetail> = {}): FamilyDetail {
  return {
    id: FAMILY,
    version: 1,
    addressText: null,
    guardians: [{ ...student().family.guardians[0] }],
    children: knownFamily().children,
    activeStudentCount: 1,
    studentCount: 2,
    allowedActions: ['EDIT_GUARDIAN', 'VIEW_HISTORY'],
    ...overrides,
  };
}

describe.each(['fr', 'ar'] as const)('required fields (%s)', (locale) => {
  const legend = locale === 'fr' ? '* champ obligatoire' : '* حقل إجباري';

  it('registration: legend, "*" + aria-required on the primary phone and relationships', async () => {
    renderWithIntl(
      <RegistrationForm
        tenantId={TENANT}
        establishments={[
          { id: E1.id, label: E1.nameFr },
          { id: E2.id, label: E2.nameFr },
        ]}
        canSetMatricule={false}
        nextMatricule={null}
        initialSibling={null}
        actions={noopActions as never}
      />,
      locale,
    );
    expect(screen.getByTestId('required-legend')).toHaveTextContent(legend);
    expect(screen.getByTestId('g0-phone')).toHaveAttribute('aria-required', 'true');
    expect(
      document.querySelector('label[for="g0-phone"] [data-slot="required-mark"]'),
    ).toBeTruthy();
    expect(screen.getByTestId('g0-relationship')).toHaveAttribute('aria-required', 'true');
    expect(screen.getByTestId('s-establishmentId')).toHaveAttribute('aria-required', 'true');
    // Optional fields keep "(facultatif)" and no "*".
    expect(screen.getByTestId('g0-email')).not.toHaveAttribute('aria-required');
    expect(screen.getByTestId('s-birthDate')).not.toHaveAttribute('aria-required');

    // A second guardian's phone is optional (only the primary's is required, AC-3).
    await userEvent.setup().click(screen.getByTestId('guardian-add'));
    expect(screen.getByTestId('g1-phone')).not.toHaveAttribute('aria-required');
    expect(screen.getByTestId('g1-relationship')).toHaveAttribute('aria-required', 'true');
  });

  it('guardian dialog: the primary guardian phone is required', async () => {
    renderWithIntl(
      <FamilyDetailView
        tenantId={TENANT}
        family={family()}
        showEstablishment={false}
        tab="file"
        actions={{} as never}
      />,
      locale,
    );
    const user = userEvent.setup();
    await user.click(screen.getByTestId('guardian-menu'));
    await user.click(await screen.findByTestId('guardian-edit'));
    const dialog = await screen.findByTestId('guardian-dialog');
    expect(within(dialog).getByTestId('required-legend')).toHaveTextContent(legend);
    expect(within(dialog).getByTestId('gd-phone')).toHaveAttribute('aria-required', 'true');
  });
});

describe.each(['fr', 'ar'] as const)('record header and tabs (%s)', (locale) => {
  it('student: the other-script name is an isolated inline run in a start-aligned line', () => {
    renderWithIntl(
      <StudentDetailView
        tenantId={TENANT}
        today="2026-12-22"
        student={student({ ...AR_STUDENT, allowedActions: ['VIEW_HISTORY'] })}
        showEstablishment={false}
        otherEstablishments={[]}
        tab="file"
        actions={studentActions as never}
      />,
      locale,
    );
    const subtitle = screen.getByTestId('student-subtitle');
    expect(subtitle.tagName).toBe('P');
    expect(subtitle).toHaveClass('text-start', 'text-base');
    expect(subtitle).not.toHaveAttribute('dir');
    const run = subtitle.querySelector('bdi')!;
    expect(run).toHaveAttribute('lang', locale === 'fr' ? 'ar' : 'fr');
    expect(run).toHaveAttribute('dir', locale === 'fr' ? 'rtl' : 'ltr');
    expect(run).toHaveTextContent(locale === 'fr' ? 'ياسين بن صالح' : 'Yassine Ben Salah');
    expect(screen.getByTestId('student-title')).toHaveClass('text-heading-six');
  });

  it.each(['file', 'history'] as const)('tabs: "%s" is the current page', (tab) => {
    renderWithIntl(
      <StudentDetailView
        tenantId={TENANT}
        today="2026-12-22"
        student={student({ allowedActions: ['VIEW_HISTORY'] })}
        showEstablishment={false}
        otherEstablishments={[]}
        tab={tab}
        history={<p>history</p>}
        actions={studentActions as never}
      />,
      locale,
    );
    const other = tab === 'file' ? 'history' : 'file';
    expect(screen.getByTestId(`tab-${tab}`)).toHaveAttribute('aria-current', 'page');
    // Selected = 2px underline + weight, not colour alone.
    expect(screen.getByTestId(`tab-${tab}`)).toHaveClass('border-brand-500', 'font-semibold');
    expect(screen.getByTestId(`tab-${other}`)).not.toHaveAttribute('aria-current');
    expect(screen.getByTestId(`tab-${other}`)).toHaveClass('border-transparent');
  });

  it('family: page title on the shared scale, one h1, tabs with aria-current', () => {
    renderWithIntl(
      <FamilyDetailView
        tenantId={TENANT}
        family={family()}
        showEstablishment={false}
        tab="history"
        history={<p>history</p>}
        actions={{} as never}
      />,
      locale,
    );
    expect(screen.getByTestId('family-title')).toHaveClass('text-heading-six');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByTestId('tab-history')).toHaveAttribute('aria-current', 'page');
  });
});

describe.each(['fr', 'ar'] as const)('PersonName secondary line (%s)', (locale) => {
  const names = {
    lastNameFr: 'Ben Salah',
    firstNameFr: 'Yassine',
    lastNameAr: 'بن صالح',
    firstNameAr: 'ياسين',
  };
  it('tables use meta-line (Arabic ≥ 14px), elsewhere meta-line-lg (Arabic ≥ 15px)', () => {
    renderWithIntl(
      <>
        <div data-testid="in-table">
          <PersonName names={names} withOther context="table" />
        </div>
        <div data-testid="in-card">
          <PersonName names={names} withOther />
        </div>
      </>,
      locale,
    );
    const inTable = within(screen.getByTestId('in-table')).getByTestId('name-other');
    const inCard = within(screen.getByTestId('in-card')).getByTestId('name-other');
    expect(inTable).toHaveClass('meta-line');
    expect(inCard).toHaveClass('meta-line-lg');
    expect(inTable).not.toHaveClass('text-gray-500');
    expect(inTable).toHaveAttribute('lang', locale === 'fr' ? 'ar' : 'fr');
    // The line follows the page's direction; only the text run has its own.
    expect(inTable).not.toHaveAttribute('dir');
    expect(inTable.querySelector('bdi')).toHaveAttribute('dir', locale === 'fr' ? 'rtl' : 'ltr');
  });
});

describe('Badge light variants (WCAG AA text on 50 grounds)', () => {
  it.each([
    ['success', 'text-green-700'],
    ['warning', 'text-amber-700'],
    ['info', 'text-sky-700'],
    ['error', 'text-red-700'],
    ['primary', 'text-brand-600'],
  ] as const)('%s → %s', (color, cls) => {
    renderWithIntl(<Badge color={color}>x</Badge>);
    expect(screen.getByText('x')).toHaveClass(cls);
  });
});
