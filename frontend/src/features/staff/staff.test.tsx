import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { choose, openChoices } from '../../../test/choose';
import { renderWithIntl } from '../../../test/intl';
import { StaffHistory } from './components/StaffHistory';
import { StaffMemberView } from './components/StaffMemberView';
import { type StaffActions, StaffView } from './components/StaffView';
import { filterStaff, NO_FILTERS } from './filter';
import { accessSchema, invitationSchema } from './schemas';
import type {
  Staff,
  StaffAccess,
  StaffHistoryEvent,
  StaffInvitation,
  StaffMember,
  StaffScope,
} from './types';

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/settings/staff',
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const S1 = { id: '0193b1c2-7a00-7000-8000-000000000501', nameFr: 'Primaire', nameAr: 'الابتدائية' };
const S2 = { id: '0193b1c2-7a00-7000-8000-000000000502', nameFr: 'Collège', nameAr: null };
const TENANT = '0193b1c2-7a00-7000-8000-00000000000a';

let next = 0;
const access = (
  role: StaffAccess['role'],
  establishment: StaffAccess['establishment'],
  manageable = true,
): StaffAccess => ({
  id: `0193b1c2-7a00-7000-8000-0000000009${String(++next).padStart(2, '0')}`,
  role,
  establishment,
  since: '2026-09-02T08:00:00Z',
  manageable,
  version: 3,
});

const person = (name: string, overrides: Partial<StaffMember> = {}): StaffMember => ({
  userId: `0193b1c2-7a00-7000-8000-0000000001${String(++next).padStart(2, '0')}`,
  displayName: name,
  email: `${name.split(' ')[0].toLowerCase()}@exemple.tn`,
  self: false,
  since: '2026-09-02T08:00:00Z',
  accesses: [],
  stopped: null,
  pendingInvitations: 0,
  stoppable: true,
  ...overrides,
});

const SALMA = person('Salma B.', {
  self: true,
  stoppable: false,
  accesses: [access('OWNER', null, false)],
});
const HELENE = person('Hélène T.', { accesses: [access('DIRECTOR', S1)], pendingInvitations: 2 });
const KARIM = person('Karim J.', {
  accesses: [access('SECRETARY', S1), access('ACCOUNTANT', S1)],
});
const AMEL = person('Amel R.', { accesses: [access('ACCOUNTANT', null)] });
const RIM = person('Rim A.', {
  stoppable: false,
  stopped: {
    stoppedAt: '2026-11-14T10:00:00Z',
    stoppedBy: 'Salma B.',
    accesses: [{ role: 'SECRETARY', establishment: S2 }],
  },
});
const invitation = (email: string, overrides: Partial<StaffInvitation> = {}): StaffInvitation => ({
  id: `0193b1c2-7a00-7000-8000-0000000003${String(++next).padStart(2, '0')}`,
  email,
  role: 'SECRETARY',
  establishment: S1,
  language: 'fr',
  status: 'PENDING',
  expiresAt: '2027-01-06T10:00:00Z',
  sentAt: '2026-12-30T10:00:00Z',
  manageable: true,
  ...overrides,
});
const STAFF: Staff = {
  severalSchools: true,
  mayGiveAllSchools: true,
  members: [SALMA, HELENE, KARIM, AMEL, RIM],
  invitations: [
    invitation('leila@exemple.tn'),
    invitation('mourad@exemple.tn', {
      role: 'ACCOUNTANT',
      establishment: S2,
      status: 'EXPIRED',
      sentAt: '2026-12-15T10:00:00Z',
    }),
  ],
};
const OWNER: StaffScope = {
  isOwner: true,
  roles: ['DIRECTOR', 'SECRETARY', 'ACCOUNTANT', 'TEACHER'],
  schools: [
    { id: S1.id, label: 'Primaire' },
    { id: S2.id, label: 'Collège' },
  ],
  allSchools: true,
  severalSchools: true,
  readOnly: false,
};
const DIRECTOR: StaffScope = {
  ...OWNER,
  isOwner: false,
  roles: ['SECRETARY', 'ACCOUNTANT', 'TEACHER'],
  schools: [{ id: S1.id, label: 'Primaire' }],
  allSchools: false,
};

const actions = {
  invite: vi.fn(),
  resend: vi.fn(),
  cancel: vi.fn(),
  add: vi.fn(),
  change: vi.fn(),
  stop: vi.fn(),
  remove: vi.fn(),
  classesOf: vi.fn(),
};
const show = (scope = OWNER, staff = STAFF, locale: 'fr' | 'ar' = 'fr') =>
  renderWithIntl(
    <StaffView
      tenantId={TENANT}
      staff={staff}
      scope={scope}
      actions={actions as unknown as StaffActions}
    />,
    locale,
  );
/** jsdom has no layout: the table and the cards are both there. */
const rows = () => within(screen.getByTestId('staff-table')).getAllByTestId('staff-row');
const row = (text: string) => rows().find((r) => r.textContent?.includes(text))!;

beforeEach(() => vi.resetAllMocks());

describe('filterStaff (AC-6)', () => {
  const names = (filters: Partial<typeof NO_FILTERS>) =>
    filterStaff(STAFF, { ...NO_FILTERS, ...filters }).active.map((m) => m.displayName);

  it('finds a name without accents or capitals, and an e-mail', () => {
    expect(names({ q: ' HELENE ' })).toEqual(['Hélène T.']);
    expect(names({ q: 'karim@' })).toEqual(['Karim J.']);
    expect(filterStaff(STAFF, { ...NO_FILTERS, q: 'mourad' }).invitations).toHaveLength(1);
  });

  it('a school also has the people of all the schools', () => {
    expect(names({ school: S2.id })).toEqual(['Salma B.', 'Amel R.']);
  });

  it('school and role are asked of the same access', () => {
    expect(names({ school: S1.id, role: 'ACCOUNTANT' })).toEqual(['Karim J.', 'Amel R.']);
    expect(names({ school: S2.id, role: 'SECRETARY' })).toEqual([]);
    expect(filterStaff(STAFF, { ...NO_FILTERS, school: S2.id, role: 'SECRETARY' }).stopped).toEqual(
      [RIM],
    );
  });
});

describe('schemas', () => {
  it('all the schools is null for the API; nothing chosen is missing', () => {
    expect(accessSchema.parse({ role: 'SECRETARY', place: 'all' }).place).toBeNull();
    expect(accessSchema.parse({ role: 'SECRETARY', place: S1.id }).place).toBe(S1.id);
    expect(accessSchema.safeParse({ role: 'OWNER', place: 'all' }).success).toBe(false);
    const codes = invitationSchema
      .safeParse({ email: '', role: '', place: '', language: 'fr' })
      .error?.issues.map((i) => `${String(i.path[0])} ${i.message}`);
    expect(codes).toContain('email validation.required');
    expect(codes).toContain('role validation.required');
    expect(codes).toContain('place validation.required');
  });

  it('a teacher is always in one school (F-111 AC-2)', () => {
    const all = { role: 'TEACHER', place: 'all' };
    expect(accessSchema.safeParse(all).error?.issues[0].path).toEqual(['place']);
    expect(
      invitationSchema.safeParse({ ...all, email: 'x@y.tn', language: 'fr' }).error?.issues,
    ).toHaveLength(1);
    expect(accessSchema.parse({ role: 'TEACHER', place: S1.id }).place).toBe(S1.id);
  });
});

describe('StaffView', () => {
  it('fr: people then invitations, with their accesses, state and menu (AC-1, AC-2)', () => {
    show();
    expect(rows()).toHaveLength(6);
    expect(screen.getByTestId('staff-tab-active')).toHaveTextContent('Personnel actuel6');
    expect(screen.getByTestId('staff-tab-stopped')).toHaveTextContent('Accès arrêté1');
    const me = within(row('Salma B.'));
    expect(me.getByText('Vous')).toBeInTheDocument();
    expect(me.queryByRole('link')).not.toBeInTheDocument();
    expect(me.queryByTestId('staff-menu')).not.toBeInTheDocument();
    expect(row('Karim J.')).toHaveTextContent('SecrétairePrimaireComptablePrimaire');
    expect(row('Karim J.')).toHaveTextContent('depuis le 02/09/2026');
    expect(within(row('Karim J.')).getByRole('link')).toHaveAttribute(
      'href',
      `/settings/staff/${KARIM.userId}`,
    );
    expect(row('Amel R.')).toHaveTextContent('Toutes les écoles');
    expect(row('leila@')).toHaveTextContent('Invitéjusqu’au 06/01/2027');
    expect(row('mourad@')).toHaveTextContent('Invitation expiréeenvoyée le 15/12/2026');
  });

  it('ar: school names in Arabic, else in French, names isolated', () => {
    show(OWNER, STAFF, 'ar');
    expect(screen.getByTestId('root')).toHaveAttribute('dir', 'rtl');
    expect(row('Karim J.')).toHaveTextContent('الكاتبالابتدائية');
    expect(row('mourad@')).toHaveTextContent('المحاسبCollège');
    expect(within(row('Karim J.')).getByText('Karim J.').tagName).toBe('BDI');
  });

  it('shows the e-mail when no name was typed (AC-1)', () => {
    const unnamed = { ...KARIM, displayName: null };
    show(OWNER, { ...STAFF, members: [unnamed], invitations: [] });
    expect(within(row('karim@')).getByRole('link')).toHaveTextContent('karim@exemple.tn');
  });

  it('filters by role and says when nobody is found (AC-6)', async () => {
    const user = userEvent.setup();
    show();
    await choose(screen.getByTestId('staff-filter-role'), 'DIRECTOR');
    expect(rows()).toHaveLength(1);
    await user.type(screen.getByTestId('staff-search'), 'zzz');
    expect(screen.getByTestId('staff-no-result')).toBeInTheDocument();
    // the totals of the tabs do not follow the filters
    expect(screen.getByTestId('staff-tab-active')).toHaveTextContent('6');
  });

  it('stopped people: what they had, when, by whom, and access again (AC-3, AC-27)', async () => {
    const user = userEvent.setup();
    actions.add.mockResolvedValue({ ok: true, data: RIM });
    show();
    await user.click(screen.getByTestId('staff-tab-stopped'));
    expect(rows()).toHaveLength(1);
    expect(row('Rim A.')).toHaveTextContent('SecrétaireCollègele 14/11/2026par Salma B.');
    await user.click(within(row('Rim A.')).getByTestId('staff-again'));
    const dialog = await screen.findByTestId('access-dialog');
    expect(within(dialog).getByTestId('access-today')).toHaveTextContent('AvantSecrétaireCollège');
    await user.click(within(dialog).getByTestId('staff-role-SECRETARY'));
    await choose(within(dialog).getByTestId('staff-place'), 'all');
    await user.click(within(dialog).getByTestId('access-submit'));
    expect(actions.add).toHaveBeenCalledWith(TENANT, RIM.userId, {
      role: 'SECRETARY',
      place: 'all',
    });
    expect(await screen.findByTestId('staff-done')).toHaveTextContent('Rim A. a un nouvel accès.');
  });

  it('a director: no school filter, who is not theirs has no menu, and a note (AC-4)', () => {
    const staff: Staff = {
      ...STAFF,
      mayGiveAllSchools: false,
      members: [
        KARIM,
        { ...AMEL, stoppable: false, accesses: [access('ACCOUNTANT', null, false)] },
      ],
      invitations: [],
    };
    show(DIRECTOR, staff);
    expect(screen.queryByTestId('staff-filter-school')).not.toBeInTheDocument();
    expect(within(row('Amel R.')).queryByTestId('staff-menu')).not.toBeInTheDocument();
    expect(within(row('Amel R.')).queryByRole('link')).not.toBeInTheDocument();
    expect(within(row('Karim J.')).getByTestId('staff-menu')).toBeInTheDocument();
    expect(screen.getByText(/est géré par le promoteur/)).toBeInTheDocument();
  });

  it('nobody but me: the first invitation is offered', () => {
    show(OWNER, { ...STAFF, members: [SALMA], invitations: [] });
    expect(screen.getByTestId('staff-empty')).toHaveTextContent(
      'Aucune personne invitée pour le moment',
    );
    expect(screen.getByTestId('staff-invite')).toHaveTextContent('Inviter une personne');
  });

  it('suspended: everything is read, nothing can be changed (AC-33)', () => {
    show({ ...OWNER, readOnly: true });
    expect(rows()).toHaveLength(6);
    expect(screen.queryByTestId('staff-invite')).not.toBeInTheDocument();
    expect(screen.queryByTestId('staff-menu')).not.toBeInTheDocument();
  });

  it('one school in the organization: places are neither shown nor asked', async () => {
    const user = userEvent.setup();
    const one = { ...OWNER, severalSchools: false, schools: [OWNER.schools[0]] };
    actions.invite.mockResolvedValue({ ok: false, code: 'server.error' });
    show(one);
    expect(row('Karim J.')).not.toHaveTextContent('Primaire');
    await user.click(screen.getByTestId('staff-invite'));
    const dialog = await screen.findByTestId('invite-dialog');
    expect(within(dialog).queryByText('École')).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Adresse e-mail'), 'x@y.tn');
    await user.click(within(dialog).getByTestId('staff-role-SECRETARY'));
    await user.click(within(dialog).getByTestId('invite-submit'));
    expect(actions.invite).toHaveBeenCalledWith(TENANT, expect.objectContaining({ place: S1.id }));
  });
});

describe('InviteDialog', () => {
  async function open(scope = OWNER, locale: 'fr' | 'ar' = 'fr') {
    const user = userEvent.setup();
    show(scope, STAFF, locale);
    await user.click(screen.getByTestId('staff-invite'));
    return { user, dialog: within(await screen.findByTestId('invite-dialog')) };
  }

  it('nothing is chosen in advance, except the language of the page (AC-8)', async () => {
    const { dialog } = await open(OWNER, 'ar');
    for (const role of OWNER.roles) {
      const choice = within(dialog.getByTestId(`staff-role-${role}`)).getByRole('radio');
      expect(choice).toHaveAttribute('aria-checked', 'false');
    }
    expect(dialog.getByTestId('staff-place')).toHaveTextContent('اختر مدرسة');
    expect(within(dialog.getByTestId('staff-language-ar')).getByRole('radio')).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('a teacher: one school, and always the same text about another organization (F-111)', async () => {
    const { user, dialog } = await open();
    expect(dialog.queryByTestId('invite-other-organization')).not.toBeInTheDocument();
    await choose(dialog.getByTestId('staff-place'), 'all');
    await user.click(dialog.getByTestId('staff-role-TEACHER'));
    expect(dialog.getByTestId('invite-other-organization')).toHaveTextContent(
      'une deuxième adresse e-mail',
    );
    // "Toutes les écoles" is no longer chosen, nor offered.
    expect(dialog.getByTestId('staff-place')).toHaveTextContent('Choisir une école');
    await user.click(dialog.getByTestId('staff-place'));
    const values = (await openChoices()).map((o) => o.dataset.value);
    expect(values).toEqual(['', S1.id, S2.id]); // the first one is "Choisir une école"
  });

  it('a director is not offered DIRECTOR, and their only school is written (AC-8)', async () => {
    const { dialog } = await open(DIRECTOR);
    expect(dialog.queryByTestId('staff-role-DIRECTOR')).not.toBeInTheDocument();
    expect(dialog.queryByTestId('staff-place')).not.toBeInTheDocument();
    expect(dialog.getByTestId('staff-place-only')).toHaveTextContent('ÉcolePrimaire');
  });

  it('already a member: said under the e-mail with role and school, until something changes', async () => {
    actions.invite.mockResolvedValue({ ok: false, code: 'invitation.alreadyMember' });
    const { user, dialog } = await open();
    await user.type(dialog.getByLabelText('Adresse e-mail'), 'karim@exemple.tn');
    await user.click(dialog.getByTestId('staff-role-SECRETARY'));
    await choose(dialog.getByTestId('staff-place'), S1.id);
    await user.click(dialog.getByTestId('invite-submit'));
    expect(await dialog.findByTestId('staff-email-error')).toHaveTextContent(
      "Cette personne est déjà secrétaire à Primaire. Aucune invitation n'a été envoyée.",
    );
    expect(dialog.getByLabelText('Adresse e-mail')).toHaveValue('karim@exemple.tn');
    expect(dialog.getByLabelText('Adresse e-mail')).toHaveAttribute('aria-invalid', 'true');
    await user.click(dialog.getByTestId('staff-role-ACCOUNTANT'));
    expect(dialog.queryByTestId('staff-email-error')).not.toBeInTheDocument();
  });

  it('already pending: a director who does not see it asks the owner (AC-11)', async () => {
    actions.invite.mockResolvedValue({ ok: false, code: 'invitation.alreadyPending' });
    const { user, dialog } = await open(DIRECTOR);
    await user.click(dialog.getByTestId('invite-submit'));
    expect(await dialog.findByTestId('staff-email-error')).toHaveTextContent(
      'demandez au promoteur',
    );
  });

  it('missing fields: each has its message', async () => {
    actions.invite.mockResolvedValue({
      ok: false,
      fieldErrors: {
        email: 'validation.required',
        role: 'validation.required',
        place: 'validation.required',
      },
    });
    const { user, dialog } = await open();
    await user.click(dialog.getByTestId('invite-submit'));
    expect(await dialog.findByTestId('staff-email-error')).toBeVisible();
    expect(dialog.getByTestId('staff-role-error')).toHaveTextContent('Choisissez un rôle.');
    expect(dialog.getByTestId('staff-place-error')).toHaveTextContent('Choisissez une école.');
  });

  it('too many e-mails: how long to wait (AC-15)', async () => {
    actions.invite.mockResolvedValue({
      ok: false,
      code: 'request.rateLimited',
      retryAfterSeconds: 1500,
    });
    const { user, dialog } = await open();
    await user.click(dialog.getByTestId('invite-submit'));
    expect(await screen.findByTestId('staff-error')).toHaveTextContent('Réessayez dans 25 minutes');
  });

  it('the link is shown once, then another person can be invited (AC-7)', async () => {
    const url = 'https://myschool.example/fr/invitations/abc';
    actions.invite.mockResolvedValue({
      ok: true,
      data: {
        invitation: invitation('leila@exemple.tn'),
        invitationUrl: url,
        emailDelivery: 'SENT',
      },
    });
    const { user, dialog } = await open();
    await user.click(dialog.getByTestId('invite-submit'));
    const link = within(await screen.findByTestId('invitation-link-dialog'));
    expect(link.getByRole('status')).toHaveTextContent(
      "Un e-mail est parti à leila@exemple.tn. L'invitation est valable jusqu'au 06/01/2027.",
    );
    expect(link.getByTestId('invitation-link')).toHaveValue(url);
    await user.click(link.getByTestId('invitation-link-copy'));
    expect(await link.findByText('Copié')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(url);
    await user.click(link.getByTestId('invite-another'));
    expect(await screen.findByTestId('invite-dialog')).toBeInTheDocument();
    expect(screen.queryByDisplayValue(url)).not.toBeInTheDocument();
  });

  it('the e-mail did not leave: copy the link or send again (AC-13)', async () => {
    const data = {
      invitation: invitation('leila@exemple.tn'),
      invitationUrl: 'https://myschool.example/fr/invitations/one',
      emailDelivery: 'FAILED',
    };
    actions.invite.mockResolvedValue({ ok: true, data });
    actions.resend.mockResolvedValue({
      ok: true,
      data: { ...data, invitationUrl: 'https://x.tn/two', emailDelivery: 'SENT' },
    });
    const { user, dialog } = await open();
    await user.click(dialog.getByTestId('invite-submit'));
    expect(await screen.findByTestId('invitation-email-failed')).toBeInTheDocument();
    await user.click(screen.getByTestId('invitation-resend'));
    await waitFor(() =>
      expect(screen.getByTestId('invitation-link')).toHaveValue('https://x.tn/two'),
    );
    expect(actions.resend).toHaveBeenCalledWith(TENANT, data.invitation.id);
  });
});

describe('StaffMemberView', () => {
  const open = (member: StaffMember, scope = OWNER, locale: 'fr' | 'ar' = 'fr') =>
    renderWithIntl(
      <StaffMemberView
        tenantId={TENANT}
        member={member}
        scope={scope}
        actions={actions as never}
        history={<p>history</p>}
      />,
      locale,
    );

  it('removes one access after saying what is left (AC-20)', async () => {
    const user = userEvent.setup();
    actions.remove.mockResolvedValue({ ok: true, data: KARIM });
    open(KARIM);
    await user.click(screen.getAllByTestId('access-remove')[1]);
    const dialog = await screen.findByTestId('remove-dialog');
    expect(dialog).toHaveTextContent('Retirer cet accès de Karim J. ?');
    expect(dialog).toHaveTextContent('À retirerComptablePrimaire');
    expect(within(dialog).getByTestId('remove-left')).toHaveTextContent('SecrétairePrimaire');
    await user.click(within(dialog).getByTestId('remove-dialog-confirm'));
    expect(actions.remove).toHaveBeenCalledWith(TENANT, KARIM.userId, KARIM.accesses[1]);
  });

  it('changes an access: today is shown, the choice of today is ready (AC-20)', async () => {
    const user = userEvent.setup();
    actions.change.mockResolvedValue({ ok: true, data: KARIM });
    open(KARIM);
    await user.click(screen.getAllByTestId('access-change')[0]);
    const dialog = within(await screen.findByTestId('access-dialog'));
    expect(dialog.getByTestId('access-today')).toHaveTextContent(
      "Aujourd'huiSecrétairePrimaireComptablePrimaire",
    );
    expect(within(dialog.getByTestId('staff-role-SECRETARY')).getByRole('radio')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await choose(dialog.getByTestId('staff-place'), 'all');
    await user.click(dialog.getByTestId('access-submit'));
    expect(actions.change).toHaveBeenCalledWith(TENANT, KARIM.userId, KARIM.accesses[0], {
      role: 'SECRETARY',
      place: 'all',
    });
  });

  it('nothing changed: the window closes without a request', async () => {
    const user = userEvent.setup();
    open(KARIM);
    await user.click(screen.getAllByTestId('access-change')[0]);
    await user.click(await screen.findByTestId('access-submit'));
    await waitFor(() => expect(screen.queryByTestId('access-dialog')).not.toBeInTheDocument());
    expect(actions.change).not.toHaveBeenCalled();
  });

  it('stops a director: the school, and how many invitations go with it (AC-22, AC-25)', async () => {
    const user = userEvent.setup();
    actions.stop.mockResolvedValue({ ok: false, code: 'resource.conflict' });
    open(HELENE);
    await user.click(screen.getByTestId('member-stop'));
    const dialog = await screen.findByTestId('stop-dialog');
    expect(dialog).toHaveTextContent("Arrêter l'accès de Hélène T. ?");
    expect(dialog).toHaveTextContent("Hélène T. n'aura plus accès à Primaire, dès maintenant.");
    expect(within(dialog).getByTestId('stop-invitations')).toHaveTextContent(
      '2 invitations envoyées par Hélène T. attendent encore une réponse. Elles seront annulées.',
    );
    await user.click(within(dialog).getByTestId('stop-dialog-confirm'));
    // AC-28: somebody else was first: a message, and the page is read again
    expect(await screen.findByTestId('staff-error')).toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalled();
  });

  it('an owner cannot be changed here (AC-24)', () => {
    open(person('Nabil O.', { stoppable: false, accesses: [access('OWNER', null, false)] }));
    expect(screen.queryByTestId('member-stop')).not.toBeInTheDocument();
    expect(screen.queryByTestId('member-add')).not.toBeInTheDocument();
    expect(screen.queryByTestId('access-change')).not.toBeInTheDocument();
    expect(screen.getByText(/géré par MySchool/)).toBeInTheDocument();
  });

  it('ar: a stopped person can get access again (AC-27)', () => {
    open(RIM, OWNER, 'ar');
    expect(screen.getByTestId('member-stopped')).toHaveTextContent('14/11/2026');
    expect(screen.getByTestId('member-add')).toHaveTextContent('إعادة الدخول');
  });
});

describe('StaffHistory (AC-30)', () => {
  const event = (overrides: Partial<StaffHistoryEvent>): StaffHistoryEvent => ({
    occurredAt: '2026-11-03T15:40:00Z',
    action: 'ACCESS_CHANGED',
    actor: { userId: 'u', displayName: 'Salma B.', roles: ['OWNER'], former: false },
    access: { role: 'SECRETARY', establishment: S1 },
    previous: null,
    ...overrides,
  });
  const EVENTS = [
    event({ previous: { role: 'SECRETARY', establishment: S2 } }),
    event({ previous: { role: 'ACCOUNTANT', establishment: S1 } }),
    event({ previous: { role: 'ACCOUNTANT', establishment: null } }),
    event({ action: 'ACCESS_STOPPED', actor: { roles: [], former: true } }),
  ];
  const data = {
    content: EVENTS,
    page: { number: 0, size: 20, totalElements: 4, totalPages: 1 },
  };

  it('fr: who, what, from what to what', () => {
    renderWithIntl(<StaffHistory data={data} userId="u1" showPlaces />);
    const lines = screen.getAllByTestId('history-event').map((e) => e.textContent);
    expect(lines[0]).toContain("Salma B. a changé l'école : Collège → Primaire");
    expect(lines[0]).toMatch(/^03\/11\/2026/);
    expect(lines[1]).toContain('a changé le rôle : Comptable → Secrétaire');
    expect(lines[2]).toContain(
      "a changé l'accès : Comptable, Toutes les écoles → Secrétaire, Primaire",
    );
    expect(lines[3]).toContain("Ancien membre du personnel a arrêté l'accès");
  });

  it('ar: the arrow follows the reading', () => {
    renderWithIntl(<StaffHistory data={data} userId="u1" showPlaces />, 'ar');
    expect(screen.getAllByTestId('history-event')[0]).toHaveTextContent('Collège ← الابتدائية');
  });

  it('empty, and not loaded', () => {
    const empty = { ...data, content: [], page: { ...data.page, totalElements: 0 } };
    const { unmount } = renderWithIntl(<StaffHistory data={empty} userId="u1" showPlaces />);
    expect(screen.getByText(/Rien pour le moment/)).toBeInTheDocument();
    unmount();
    renderWithIntl(<StaffHistory data={null} userId="u1" showPlaces />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
