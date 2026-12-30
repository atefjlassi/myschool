import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { choose } from '../../../test/choose';
import { renderWithIntl } from '../../../test/intl';
import { DuplicateDialog } from './components/DuplicateDialog';
import { FamilyDetailView } from './components/FamilyDetailView';
import { HistoryTable } from './components/HistoryTable';
import { KnownPhoneCallout } from './components/KnownPhoneCallout';
import { MatriculeSettingsForm } from './components/MatriculeSettingsForm';
import { RegistrationForm } from './components/RegistrationForm';
import { StudentDetailView } from './components/StudentDetailView';
import type { FamilyDetail, FamilyLookupFamily, HistoryEventPage, StudentDetail } from './types';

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

/** The phone lookup answers `body`; the establishment has no school year (no level to choose). */
const lookupAnswering = (body: unknown) =>
  vi.fn(async (url: string) =>
    Response.json(url === '/bff/family-lookups' ? body : { years: [], year: null, levels: [] }),
  );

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

describe.each(['fr', 'ar'] as const)('RegistrationForm (%s, design §3.3)', (locale) => {
  const render = (props: Partial<Parameters<typeof RegistrationForm>[0]> = {}) =>
    renderWithIntl(
      <RegistrationForm
        tenantId={TENANT}
        establishments={[{ id: E1.id, label: E1.nameFr }]}
        canSetMatricule={false}
        nextMatricule={null}
        initialSibling={null}
        actions={noopActions as never}
        {...props}
      />,
      locale,
    );

  it('the fields are usable once hydrated (they are disabled in the server HTML)', () => {
    render();
    expect(screen.getByTestId('registration-fields')).toBeEnabled();
    expect(screen.getByTestId('g0-phone')).toBeEnabled();
  });

  it('tab order: phone → relationship → FR names → AR names → second phone → e-mail → add a guardian', async () => {
    render();
    const user = userEvent.setup();
    screen.getByTestId('g0-phone').focus();
    const order = [
      'g0-relationship',
      'g0-lastNameFr',
      'g0-firstNameFr',
      'g0-lastNameAr',
      'g0-firstNameAr',
      'g0-secondPhone',
      'g0-email',
      'guardian-add',
    ];
    for (const id of order) {
      await user.tab();
      expect(document.activeElement).toBe(screen.getByTestId(id));
    }
    expect(screen.getByTestId('g0-lastNameAr')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByTestId('g0-lastNameAr')).toHaveAttribute('lang', 'ar');
    expect(screen.getByTestId('g0-lastNameFr')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByTestId('g0-phone')).toHaveAttribute('dir', 'ltr');
  });

  it('up to 4 guardians, then the limit note (AC-13); the first one cannot be removed', async () => {
    render();
    const user = userEvent.setup();
    for (let i = 0; i < 3; i++) await user.click(screen.getByTestId('guardian-add'));
    expect(screen.getByTestId('guardian-card-3')).toBeInTheDocument();
    expect(screen.queryByTestId('guardian-add')).not.toBeInTheDocument();
    expect(screen.getByTestId('guardian-limit')).toBeInTheDocument();
    expect(screen.queryByTestId('g0-remove')).not.toBeInTheDocument();
    expect(screen.getByTestId('g3-remove')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('the first guardian is sent as the main one', async () => {
    const register = vi.fn(async () => ({ ok: false as const, code: 'server.error' }));
    render({ actions: { register, addToFamily: vi.fn() } as never });
    await userEvent.click(screen.getByTestId('registration-save'));
    await waitFor(() => expect(register).toHaveBeenCalledOnce());
    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({ values: expect.objectContaining({ primaryIndex: 0 }) }),
    );
  });

  it('summary: the new family and the student as they are typed', async () => {
    render();
    const user = userEvent.setup();
    const summary = screen.getByTestId('registration-summary');
    await user.type(screen.getByTestId('g0-lastNameFr'), 'Zouari');
    await user.type(screen.getByTestId('s-firstNameFr'), 'Lina');
    expect(summary).toHaveTextContent(
      locale === 'fr' ? 'Famille Zouari (nouvelle)' : 'عائلة Zouari (جديدة)',
    );
    expect(summary).toHaveTextContent('Lina');
    expect(within(summary).getByTestId('incomplete-callout')).toBeInTheDocument();
  });

  it('unknown phone: announced as free', async () => {
    vi.stubGlobal('fetch', lookupAnswering({ found: false }));
    render();
    await userEvent.type(screen.getByTestId('g0-phone'), '24 118 602');
    await waitFor(
      () =>
        expect(screen.getByTestId('g0-lookup-status')).toHaveTextContent(
          locale === 'fr' ? 'Numéro libre' : 'رقم غير مستعمل',
        ),
      { timeout: 3000 },
    );
  });

  it('failed lookup: never announced as free', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);
    render();
    await userEvent.type(screen.getByTestId('g0-phone'), '24 118 602');
    await waitFor(() => expect(fetchMock).toHaveBeenCalled(), { timeout: 3000 });
    await waitFor(() => expect(screen.getByTestId('g0-lookup-status')).toBeEmptyDOMElement());
    expect(screen.getByTestId('registration-save')).toBeEnabled();
  });

  it('known family: saving waits for the answer (AC-8, AC-9)', async () => {
    vi.stubGlobal('fetch', lookupAnswering({ found: true, family: knownFamily() }));
    render();
    const user = userEvent.setup();
    await user.type(screen.getByTestId('g0-phone'), '20 000 101');
    const callout = await screen.findByTestId('known-phone', {}, { timeout: 3000 });
    const save = screen.getByTestId('registration-save');
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription(
      locale === 'fr' ? /rejoint la Famille Ben Salah/ : /عائلة بن صالح/,
    );
    await user.click(within(callout).getByTestId('known-phone-not-this'));
    expect(save).toBeEnabled();
  });

  it('matricule: automatic, or typed by an owner or director; the focus follows', async () => {
    render({ canSetMatricule: true, nextMatricule: '00013' });
    const user = userEvent.setup();
    expect(screen.getByTestId('s-matricule-auto')).toHaveTextContent('00013');
    await user.click(screen.getByTestId('s-matricule-manual'));
    await waitFor(() => expect(screen.getByTestId('s-matricule')).toHaveFocus());
    await user.click(screen.getByTestId('s-matricule-automatic'));
    await waitFor(() => expect(screen.getByTestId('s-matricule-manual')).toHaveFocus());
  });

  it('live incomplete callout once a name is typed, never blocking (AC-6)', async () => {
    render();
    const user = userEvent.setup();
    expect(screen.queryByTestId('incomplete-callout')).not.toBeInTheDocument();
    await user.type(screen.getByTestId('s-lastNameFr'), 'Ben Salah');
    await user.type(screen.getByTestId('s-firstNameFr'), 'Yassine');
    const callout = screen.getByTestId('incomplete-callout');
    expect(callout).toHaveAttribute('role', 'note');
    expect(callout.querySelectorAll('li')).toHaveLength(3);
  });

  it('a SECRETARY sees an automatic matricule; OWNER/DIRECTOR choose', () => {
    render();
    expect(screen.queryByTestId('s-matricule-manual')).not.toBeInTheDocument();
    expect(screen.getByTestId('s-establishment-text')).toHaveTextContent(E1.nameFr);
  });

  it('known phone → callout, then sibling mode with the family read-only (AC-8)', async () => {
    const fetchMock = lookupAnswering({ found: true, family: knownFamily() });
    vi.stubGlobal('fetch', fetchMock);
    render({ canSetMatricule: true, nextMatricule: '00013' });
    const user = userEvent.setup();
    await user.type(screen.getByTestId('g0-phone'), '20 000 101');
    const callout = await screen.findByTestId('known-phone', {}, { timeout: 3000 });
    expect(fetchMock).toHaveBeenCalledWith(
      '/bff/family-lookups',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ phone: '+21620000101' }) }),
    );
    expect(within(callout).getAllByTestId('child-out-of-scope')).toHaveLength(1);
    await user.click(within(callout).getByTestId('known-phone-add'));
    expect(screen.getByTestId('sibling-family')).toBeInTheDocument();
    expect(screen.queryByTestId('g0-phone')).not.toBeInTheDocument();
    expect(screen.getByTestId('registration-save')).toHaveTextContent(
      locale === 'fr' ? "Enregistrer l'élève" : 'حفظ التلميذ',
    );
  });

  it('shows the error summary and field errors from the action (values kept)', async () => {
    const register = vi.fn(async () => ({
      ok: false as const,
      code: 'guardian.phoneInUse',
      fieldErrors: { 'guardians[0].phone': 'guardian.phoneInUse' },
    }));
    render({ actions: { register, addToFamily: vi.fn() } as never });
    const user = userEvent.setup();
    await user.type(screen.getByTestId('s-lastNameFr'), 'Ben');
    await user.click(screen.getByTestId('registration-save'));
    const summary = await screen.findByTestId('error-summary');
    await waitFor(() => expect(summary).toHaveFocus());
    expect(screen.getByTestId('g0-phone')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('s-lastNameFr')).toHaveValue('Ben');
  });
});

describe.each(['fr', 'ar'] as const)('KnownPhoneCallout / DuplicateDialog (%s)', (locale) => {
  it('out-of-scope child: name + establishment only, no matricule (AC-28)', () => {
    renderWithIntl(
      <KnownPhoneCallout
        family={knownFamily()}
        dismissed={false}
        otherGuardiansTyped
        onAdd={vi.fn()}
        onDismiss={vi.fn()}
      />,
      locale,
    );
    const out = screen.getByTestId('child-out-of-scope');
    expect(out).toHaveTextContent(locale === 'fr' ? E2.nameFr : E2.nameAr);
    expect(out).not.toHaveTextContent('00013');
    expect(screen.getByTestId('child-in-scope')).toHaveTextContent('00001');
    expect(screen.getByTestId('known-phone-discard')).toBeInTheDocument();
  });

  it('duplicate dialog: "Revenir au formulaire" has the default focus; out-of-scope has no link', async () => {
    renderWithIntl(
      <DuplicateDialog
        duplicates={[
          {
            inScope: true,
            id: '0193b1c2-7a00-7000-8000-000000000c01',
            matricule: '00001',
            birthDate: '2016-03-14',
            lastNameFr: 'Ben Salah',
            firstNameFr: 'Yassine',
            establishment: E1,
          },
          { inScope: false, lastNameFr: 'Kefi', firstNameFr: 'Omar', establishment: E2 },
        ]}
        pending={false}
        onBack={vi.fn()}
        onConfirm={vi.fn()}
      />,
      locale,
    );
    const dialog = await screen.findByTestId('duplicate-dialog');
    await waitFor(() => expect(within(dialog).getByTestId('duplicate-back')).toHaveFocus());
    expect(within(dialog).getAllByTestId('duplicate-open')).toHaveLength(1);
    expect(within(dialog).getAllByTestId('duplicate-match')[1]).not.toHaveTextContent('00014');
  });
});

function renderDetail(detail: StudentDetail, locale: 'fr' | 'ar') {
  return renderWithIntl(
    <StudentDetailView
      tenantId={TENANT}
      today="2026-12-22"
      student={detail}
      showEstablishment={false}
      otherEstablishments={[]}
      tab="file"
      actions={studentActions as never}
    />,
    locale,
  );
}

describe.each(['fr', 'ar'] as const)('StudentDetailView (%s, design §3.4)', (locale) => {
  it('buttons come from allowedActions; incomplete callout offers "Compléter"', async () => {
    renderWithIntl(
      <StudentDetailView
        tenantId={TENANT}
        today="2026-12-22"
        student={student()}
        showEstablishment={false}
        otherEstablishments={[]}
        tab="file"
        actions={studentActions as never}
      />,
      locale,
    );
    expect(screen.getByTestId('student-edit')).toBeInTheDocument();
    expect(screen.getByTestId('incomplete-complete')).toBeInTheDocument();
    expect(screen.getByTestId('add-sibling')).toHaveAttribute(
      'href',
      `/students/new?familyId=${FAMILY}`,
    );
    expect(screen.queryByTestId('badge-read-only')).not.toBeInTheDocument();
    expect(screen.queryByTestId('tab-history')).not.toBeInTheDocument();
    expect(screen.getByTestId('sibling-out-of-scope')).toHaveTextContent(
      locale === 'fr' ? E2.nameFr : E2.nameAr,
    );
    const user = userEvent.setup();
    await user.click(screen.getByTestId('student-more'));
    expect(await screen.findByTestId('action-archive')).toBeInTheDocument();
    expect(screen.queryByTestId('action-delete')).not.toBeInTheDocument();
  });

  it('design §6: the <h1> takes focus after an announced action, again after the next one', async () => {
    const steps: Array<[string | null, number]> = [
      [null, 2],
      ['archived-3', 3],
      ['restored-4', 4],
    ];
    function Harness() {
      const [step, setStep] = useState(0);
      const [focusKey, version] = steps[step];
      return (
        <>
          <button type="button" onClick={() => setStep((n) => n + 1)}>
            next
          </button>
          <StudentDetailView
            tenantId={TENANT}
            today="2026-12-22"
            student={student({ version })}
            showEstablishment={false}
            otherEstablishments={[]}
            done={focusKey ? 'ok' : null}
            focusKey={focusKey}
            tab="file"
            actions={studentActions as never}
          />
        </>
      );
    }
    renderWithIntl(<Harness />, locale);
    const user = userEvent.setup();
    const title = screen.getByTestId('student-title');
    expect(title).not.toHaveFocus();
    expect(title).toHaveAttribute('tabindex', '-1');
    await user.click(screen.getByRole('button', { name: 'next' }));
    expect(title).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'next' }));
    expect(title).toHaveFocus();
  });

  it('read-only (ACCOUNTANT): no action at all, "Consultation seule" badge', () => {
    renderWithIntl(
      <StudentDetailView
        tenantId={TENANT}
        today="2026-12-22"
        student={student({ allowedActions: [] })}
        showEstablishment={false}
        otherEstablishments={[]}
        tab="file"
        actions={studentActions as never}
      />,
      locale,
    );
    expect(screen.getByTestId('badge-read-only')).toBeInTheDocument();
    expect(screen.queryByTestId('student-edit')).not.toBeInTheDocument();
    expect(screen.queryByTestId('student-more')).not.toBeInTheDocument();
    expect(screen.queryByTestId('add-sibling')).not.toBeInTheDocument();
    expect(screen.queryByTestId('incomplete-complete')).not.toBeInTheDocument();
  });

  it('archived banner, restore for OWNER/DIRECTOR (AC-22)', async () => {
    renderWithIntl(
      <StudentDetailView
        tenantId={TENANT}
        today="2026-12-22"
        student={student({
          status: 'ARCHIVED',
          archivedOn: '2026-11-15',
          archiveReason: 'LEFT',
          allowedActions: ['EDIT', 'RESTORE', 'VIEW_HISTORY'],
        })}
        showEstablishment={false}
        otherEstablishments={[]}
        tab="file"
        actions={studentActions as never}
      />,
      locale,
    );
    const banner = screen.getByTestId('archived-banner');
    expect(banner).toHaveTextContent(locale === 'fr' ? '15 novembre 2026' : '2026');
    expect(screen.getByTestId('tab-history')).toBeInTheDocument();
    // Restore is the main action; editing stays possible from the menu.
    expect(screen.getByTestId('student-restore')).toBeInTheDocument();
    expect(screen.queryByTestId('student-edit')).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('student-more'));
    expect(await screen.findByTestId('action-edit')).toBeInTheDocument();
    expect(screen.queryByTestId('action-restore')).not.toBeInTheDocument();
  });

  it('key facts under the name: age (12th birthday is tomorrow), matricule, establishment', () => {
    renderDetail(student({ birthDate: '2014-12-23' }), locale);
    const facts = screen.getByTestId('student-facts');
    expect(within(facts).getByTestId('fact-age')).toHaveTextContent(
      locale === 'fr' ? /^11 ans$/ : /^11 سنة$/,
    );
    expect(within(facts).getByTestId('fact-matricule')).toHaveTextContent('00001');
    expect(within(facts).getByTestId('fact-establishment')).toHaveTextContent(
      locale === 'fr' ? E1.nameFr : E1.nameAr,
    );
  });

  it('no birth date: the age is flagged as not provided', () => {
    renderDetail(student({ birthDate: null, documentGaps: ['BIRTH_DATE'] }), locale);
    expect(within(screen.getByTestId('fact-age')).getByTestId('not-provided')).toBeInTheDocument();
  });

  it('the warning says what is missing', () => {
    renderDetail(student({ documentGaps: ['NAME_AR', 'BIRTH_DATE'] }), locale);
    const callout = screen.getByTestId('incomplete-callout');
    expect(callout).toHaveTextContent(
      locale === 'fr'
        ? 'Nom arabe manquant. Date de naissance manquante.'
        : 'لم يُدخَل الاسم بالعربية. لم يُدخَل تاريخ الولادة.',
    );
  });

  it('family first: each guardian with a phone has a call link; without a phone, none', () => {
    const base = student();
    const [father] = base.family.guardians;
    const mother = {
      ...father,
      id: '0193b1c2-7a00-7000-8000-000000000b02',
      firstNameFr: 'Leïla',
      relationship: 'MOTHER' as const,
      phone: null,
      primary: false,
    };
    renderDetail(student({ family: { ...base.family, guardians: [father, mother] } }), locale);
    const calls = within(screen.getByTestId('family-guardians')).getAllByRole('link');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveAttribute('href', 'tel:+21620000101');
    expect(calls[0]).toHaveAccessibleName(/\+216 20 000 101/);
    const family = screen.getByTestId('family-card');
    const identity = screen.getByTestId('identity-card');
    expect(family.compareDocumentPosition(identity)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('identity: French and Arabic names side by side in one table', () => {
    renderDetail(student(), locale);
    const table = within(screen.getByTestId('identity-card')).getByRole('table');
    expect(within(table).getAllByRole('columnheader')).toHaveLength(2);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Ben Salah');
    expect(within(rows[0]).getByText('Ben Salah')).toHaveAttribute('lang', 'fr');
    expect(within(rows[1]).getByTestId('not-provided')).toBeInTheDocument(); // no Arabic name
  });
});

describe.each(['fr', 'ar'] as const)('FamilyDetailView (%s, design §3.7)', (locale) => {
  const family = (overrides: Partial<FamilyDetail> = {}): FamilyDetail => ({
    id: FAMILY,
    version: 1,
    addressText: null,
    guardians: [
      { ...student().family.guardians[0] },
      {
        id: '0193b1c2-7a00-7000-8000-000000000b02',
        version: 0,
        lastNameFr: 'Trabelsi',
        firstNameFr: 'Amel',
        lastNameAr: null,
        firstNameAr: null,
        relationship: 'MOTHER',
        phone: null,
        email: null,
        primary: false,
        documentGaps: ['NAME_AR'],
      },
    ],
    children: knownFamily().children,
    activeStudentCount: 1,
    studentCount: 2,
    allowedActions: [
      'EDIT_ADDRESS',
      'ADD_GUARDIAN',
      'EDIT_GUARDIAN',
      'SET_PRIMARY_GUARDIAN',
      'REMOVE_GUARDIAN',
      'ADD_SIBLING',
    ],
    ...overrides,
  });

  const openMenu = async (row: HTMLElement) => {
    await userEvent.click(within(row).getByTestId('guardian-menu'));
    return screen.findByRole('menu');
  };

  it('refused actions stay in the menu with their reason (AC-14, AC-15)', async () => {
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
    const rows = screen.getAllByTestId('guardian-row');
    // Primary guardian: cannot be removed while primary.
    let menu = await openMenu(rows[0]);
    expect(within(menu).queryByTestId('guardian-make-primary')).not.toBeInTheDocument();
    const remove = within(menu).getByTestId('guardian-remove');
    expect(remove).toHaveAttribute('aria-disabled', 'true');
    expect(remove).toHaveTextContent(locale === 'fr' ? 'ne peut pas être retiré' : 'لا يمكن حذف');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());

    // Other guardian without a phone: cannot become primary, can be removed.
    menu = await openMenu(rows[1]);
    const makePrimary = within(menu).getByTestId('guardian-make-primary');
    expect(makePrimary).toHaveAttribute('aria-disabled', 'true');
    expect(makePrimary).toHaveTextContent(locale === 'fr' ? 'un téléphone' : 'رقم هاتف');
    expect(within(menu).getByTestId('guardian-remove')).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.queryByTestId('family-delete')).not.toBeInTheDocument();
  });

  it('4 guardians: add disabled with the limit text (AC-13); read-only hides everything', () => {
    const four = family();
    four.guardians = [
      ...four.guardians,
      { ...four.guardians[1], id: 'x3' },
      { ...four.guardians[1], id: 'x4' },
    ];
    const { unmount } = renderWithIntl(
      <FamilyDetailView
        tenantId={TENANT}
        family={four}
        showEstablishment={false}
        tab="file"
        actions={{} as never}
      />,
      locale,
    );
    expect(screen.getByTestId('guardian-add')).toBeDisabled();
    expect(screen.getByTestId('guardian-limit')).toBeInTheDocument();
    unmount();
    renderWithIntl(
      <FamilyDetailView
        tenantId={TENANT}
        family={family({ allowedActions: [] })}
        showEstablishment={false}
        tab="file"
        actions={{} as never}
      />,
      locale,
    );
    expect(screen.getByTestId('badge-read-only')).toBeInTheDocument();
    expect(screen.queryByTestId('guardian-add')).not.toBeInTheDocument();
    expect(screen.queryByTestId('guardian-menu')).not.toBeInTheDocument();
    expect(screen.queryByTestId('address-edit')).not.toBeInTheDocument();
  });

  it('header: name in the other script, active children, main phone, establishments', () => {
    renderWithIntl(
      <FamilyDetailView
        tenantId={TENANT}
        family={family()}
        showEstablishment
        tab="file"
        actions={{} as never}
      />,
      locale,
    );
    const subtitle = screen.getByTestId('family-subtitle');
    expect(subtitle).toHaveTextContent(locale === 'fr' ? 'عائلة بن صالح' : 'Famille Ben Salah');
    expect(subtitle.querySelector('bdi')).toHaveAttribute('dir', locale === 'fr' ? 'rtl' : 'ltr');
    expect(screen.getByTestId('fact-children')).toHaveTextContent('1');
    expect(screen.getByTestId('fact-phone')).toHaveTextContent('+216 20 000 101');
    const places = screen.getByTestId('fact-establishments');
    expect(places).toHaveTextContent(locale === 'fr' ? E1.nameFr : E1.nameAr);
    expect(places).toHaveTextContent(locale === 'fr' ? E2.nameFr : E2.nameAr);
  });

  it('children: a link in scope, plain text for another establishment (AC-28)', () => {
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
    expect(within(screen.getByTestId('child-in-scope')).getByRole('link')).toHaveAttribute(
      'href',
      '/students/0193b1c2-7a00-7000-8000-000000000c01',
    );
    const other = screen.getByTestId('child-out-of-scope');
    expect(within(other).queryByRole('link')).not.toBeInTheDocument();
    expect(other).toHaveTextContent(locale === 'fr' ? E2.nameFr : E2.nameAr);
  });

  it('a family without student: note and delete for the OWNER (AC-23)', () => {
    renderWithIntl(
      <FamilyDetailView
        tenantId={TENANT}
        family={family({
          children: [],
          studentCount: 0,
          activeStudentCount: 0,
          allowedActions: ['DELETE', 'EDIT_ADDRESS'],
        })}
        showEstablishment={false}
        tab="file"
        actions={{} as never}
      />,
      locale,
    );
    expect(screen.getByTestId('family-no-student')).toBeInTheDocument();
    expect(screen.getByTestId('family-delete')).toBeInTheDocument();
  });
});

describe.each(['fr', 'ar'] as const)('HistoryTable / MatriculeSettingsForm (%s)', (locale) => {
  it('former staff and the "Refusé" badge (AC-33, G11, Q12)', () => {
    const data: HistoryEventPage = {
      content: [
        {
          occurredAt: '2026-12-03T10:30:00Z',
          action: 'student.deleted',
          outcome: 'denied',
          targetType: 'STUDENT',
          actor: { userId: 'u1', displayName: 'Sami Trabelsi', roles: ['OWNER'], former: false },
        },
        {
          occurredAt: '2026-12-02T09:15:00Z',
          action: 'student.viewed',
          outcome: 'ok',
          targetType: 'STUDENT',
          actor: { userId: null, displayName: null, roles: [], former: true },
        },
      ],
      page: { number: 0, size: 20, totalElements: 2, totalPages: 1 },
    };
    renderWithIntl(<HistoryTable data={data} hrefFor={() => '#'} />, locale);
    const rows = screen.getAllByTestId('history-row');
    expect(rows[0]).toHaveTextContent(/0?3\D*12\D*2026.*11:30/);
    expect(within(rows[0]).getByTestId('history-denied')).toBeInTheDocument();
    expect(within(rows[1]).getByTestId('history-former')).toHaveTextContent(
      locale === 'fr' ? 'Ancien membre du personnel' : 'عضو سابق في الإطار',
    );
  });

  it('has a text for every action on money (F-105 AC-59)', () => {
    // backend: FinanceAuditActions
    const actions = [
      'payment.recorded',
      'payment.cancelled',
      'cheque.cleared',
      'cheque.rejected',
      'cheque.returned',
      'cheque.putBack',
      'credit.used',
      'credit.useUndone',
      'refund.recorded',
      'refund.cancelled',
      'receipt.opened',
    ];
    const data: HistoryEventPage = {
      content: actions.map((action) => ({
        occurredAt: '2026-12-03T10:30:00Z',
        action,
        outcome: 'ok',
        targetType: 'PAYMENT',
        actor: { userId: 'u1', displayName: 'Sami Trabelsi', roles: ['OWNER'], former: false },
      })),
      page: { number: 0, size: 20, totalElements: actions.length, totalPages: 1 },
    };
    renderWithIntl(<HistoryTable data={data} hrefFor={() => '#'} />, locale);
    const texts = screen
      .getAllByTestId('history-row')
      .map((row) => within(row).getAllByRole('cell')[2].textContent);
    expect(new Set(texts).size).toBe(actions.length);
    expect(texts).not.toContain(locale === 'fr' ? 'Autre action' : 'إجراء آخر');
  });

  it('preview: prefix upper-cased, width is a minimum, invalid prefix → "—" (AC-27)', async () => {
    renderWithIntl(
      <MatriculeSettingsForm
        tenantId={TENANT}
        // 00013 and 00014 were typed by hand: the server's first free number is 15.
        numbering={{ prefix: '', width: 5, nextNumber: 13, nextMatricule: '00015', version: 0 }}
        readOnly={false}
        action={vi.fn() as never}
      />,
      locale,
    );
    const user = userEvent.setup();
    expect(screen.getByTestId('mat-next')).toHaveTextContent('00015');
    expect(screen.queryByTestId('mat-format-note')).not.toBeInTheDocument();
    await user.type(screen.getByTestId('mat-prefix'), 'ol-');
    expect(screen.getByTestId('mat-prefix')).toHaveValue('OL-');
    await choose(screen.getByTestId('mat-width'), '4');
    // Review #2: never a client-computed number; the server's number in the new format only.
    expect(screen.getByTestId('mat-next')).toHaveTextContent('OL-0015');
    expect(screen.getByTestId('mat-format-note')).toBeInTheDocument();
    expect(screen.getByTestId('mat-preview')).not.toHaveTextContent('OL-0016');
    await user.type(screen.getByTestId('mat-prefix'), '/');
    expect(screen.getByTestId('mat-next')).toHaveTextContent('—');
    expect(screen.getByTestId('mat-prefix')).toHaveAttribute('aria-invalid', 'true');
  });
});
