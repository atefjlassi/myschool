import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { choose } from '../../../test/choose';
import { renderWithIntl } from '../../../test/intl';
import { FileWizard } from './components/FileWizard';
import { OpeningBalanceNote } from './components/OpeningBalanceNote';
import { OpeningBalancesView } from './components/OpeningBalancesView';
import { OpeningClosed } from './components/parts';
import type {
  FilePreview,
  FileRow,
  OpeningBalanceEffect,
  OpeningBalanceList,
  OpeningBalanceRow,
} from './types';

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => nav,
  Link: ({ prefetch, ...props }: React.ComponentProps<'a'> & { prefetch?: boolean }) => {
    void prefetch;
    return <a {...props} />;
  },
}));

const BY = { userId: 'u1', displayName: 'Salma B.' };
const person = (id: string, lastNameFr: string, firstNameFr: string) => ({
  id,
  matricule: id,
  lastNameFr,
  firstNameFr,
  lastNameAr: 'العياري',
  firstNameAr: 'ياسمين',
});
const effect = (over: Partial<OpeningBalanceEffect> = {}): OpeningBalanceEffect => ({
  studentId: '00156',
  late: '0.000',
  months: [],
  credit: '0.000',
  ...over,
});
const LIST: OpeningBalanceList = {
  planActive: true,
  academicYearId: 'y1',
  firstMonth: '2027-01',
  classes: [
    { schoolClassId: 'c1', name: '7B1', students: 3, balances: 1 },
    { schoolClassId: null, name: null, students: 1, balances: 0 },
  ],
  students: [
    { student: person('00214', 'Ayari', 'Yasmine'), version: null, balance: null, effect: null },
    { student: person('00187', 'Ben Amor', 'Youssef'), version: null, balance: null, effect: null },
    {
      student: person('00156', 'Chebbi', 'Adam'),
      version: 2,
      balance: {
        kind: 'OWED',
        amount: '280.000',
        recordedAt: '2026-12-31T09:00:00Z',
        recordedBy: BY,
      },
      effect: effect({ late: '280.000' }),
    },
  ],
};

const save = vi.fn();
let answers: Record<string, unknown>;
let asked: Array<{ path: string; body: unknown }>;

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  save.mockResolvedValue({
    ok: true,
    saved: { owed: 1, paidAhead: 1, removed: 0, unchanged: 0 },
  });
  asked = [];
  answers = {
    '/bff/opening-balance-effects': (body: { rows: OpeningBalanceRow[] }) =>
      body.rows.map((r) =>
        r.kind === 'OWED'
          ? effect({ studentId: r.studentId, late: r.amount! })
          : effect({
              studentId: r.studentId,
              months: ['2027-01', '2027-02', '2027-03'].map((month) => ({
                month,
                amount: '280.000',
                settled: true,
              })),
              credit: '70.000',
            }),
      ),
  };
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    asked.push({ path, body });
    const answer = answers[path];
    const value = typeof answer === 'function' ? answer(body) : answer;
    return value instanceof Response ? value : Response.json(value ?? {});
  });
});

const plain = (el: HTMLElement) =>
  (el.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/[\u00a0\u202f]/g, ' ');

function show(locale: 'fr' | 'ar' = 'fr', list = LIST) {
  return renderWithIntl(
    <OpeningBalancesView
      tenantId="t1"
      establishmentId="e1"
      school="Collège"
      year={{ id: 'y1', label: '2026-2027' }}
      classId="c1"
      list={list}
      action={save}
    />,
    locale,
  );
}
const line = (matricule: string) =>
  screen
    .getAllByTestId('opening-line')
    .find((l) => l.dataset.student === matricule)! as HTMLElement;
const field = (matricule: string, key: 'owed' | 'ahead') =>
  within(line(matricule)).getByTestId(`opening-${key}`);

describe('balances of a class (F-110 AC-1 to AC-4, AC-10)', () => {
  it('shows the students, the months concerned and what is saved', () => {
    show();
    expect(screen.getAllByTestId('opening-line')).toHaveLength(3);
    expect(screen.getByTestId('opening-count')).toHaveTextContent('3 élèves, 1 solde enregistré');
    expect(field('00156', 'owed')).toHaveValue('280');
    expect(plain(line('00156'))).toContain('En retard');
    expect(plain(line('00156'))).toContain('Enregistré le 31/12/2026 par Salma B.');
    expect(plain(line('00214'))).toContain('Rien à saisir');
    expect(plain(screen.getByTestId('opening-page'))).toContain('avant janvier 2027');
    expect(field('00214', 'owed')).toHaveAccessibleName(/Reste dû.*Ayari Yasmine/);
  });

  it('says what an amount gives before saving, then sends only what changed', async () => {
    const user = userEvent.setup();
    show();
    await user.type(field('00214', 'owed'), '560');
    await user.type(field('00187', 'ahead'), '910');
    await waitFor(() =>
      expect(plain(line('00187'))).toContain('janvier à mars, 70,000 DT en avoir'),
    );
    expect(plain(line('00214'))).toContain('560,000 DT à payer en premier');
    expect(screen.getByTestId('opening-changes')).toHaveTextContent('2 modifications');

    await user.click(screen.getByTestId('opening-save'));
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(save).toHaveBeenCalledWith({
      tenantId: 't1',
      establishmentId: 'e1',
      source: 'MANUAL',
      rows: [
        { studentId: '00214', version: null, kind: 'OWED', amount: '560.000' },
        { studentId: '00187', version: null, kind: 'PAID_AHEAD', amount: '910.000' },
      ],
    });
    expect(await screen.findByTestId('opening-saved')).toHaveTextContent('2 soldes enregistrés');
  });

  it('says a mistake on the line and keeps what is typed; nothing is sent', async () => {
    const user = userEvent.setup();
    show();
    await user.type(field('00214', 'owed'), '560');
    await user.type(field('00214', 'ahead'), '280');
    await user.type(field('00187', 'ahead'), '84O');
    expect(screen.queryByTestId('opening-line-error')).toBeNull();
    await user.click(screen.getByTestId('opening-save'));
    expect(within(line('00214')).getByTestId('opening-line-error')).toHaveTextContent(
      'Une seule case par élève',
    );
    expect(within(line('00187')).getByTestId('opening-line-error')).toHaveTextContent('Un montant');
    expect(screen.getByRole('alert')).toHaveTextContent('2 élèves à corriger');
    expect(field('00214', 'owed')).toHaveFocus();
    expect(field('00187', 'ahead')).toHaveValue('84O');
    expect(save).not.toHaveBeenCalled();
  });

  it('a refused row is named, and the typed values stay', async () => {
    save.mockResolvedValue({
      ok: false,
      code: 'payment.refunded',
      fieldErrors: { 'rows[0]': 'payment.refunded' },
    });
    const user = userEvent.setup();
    show();
    await user.clear(field('00156', 'owed'));
    await user.click(screen.getByTestId('opening-save'));
    expect(await within(line('00156')).findByTestId('opening-line-error')).toHaveTextContent(
      'Annulez d’abord le remboursement',
    );
    expect(save.mock.calls[0][0].rows).toEqual([
      { studentId: '00156', version: 2, kind: null, amount: null },
    ]);
    expect(field('00156', 'owed')).toHaveValue('');
  });

  it('a click without any change says so', async () => {
    show();
    await userEvent.setup().click(screen.getByTestId('opening-save'));
    expect(screen.getByTestId('opening-changes')).toHaveTextContent('Rien à enregistrer');
    expect(save).not.toHaveBeenCalled();
  });

  it('another class asks first when something is typed', async () => {
    const user = userEvent.setup();
    show();
    await user.type(field('00214', 'owed'), '5');
    await choose(screen.getByTestId('opening-class'), 'none');
    await user.click(await screen.findByTestId('leave-page-stay'));
    expect(nav.push).not.toHaveBeenCalled();
    await choose(screen.getByTestId('opening-class'), 'none');
    await user.click(await screen.findByTestId('leave-page-confirm'));
    expect(nav.push).toHaveBeenCalledWith('/fee-plan/opening-balances?establishment=e1&class=none');
  });

  it('shows who changed what', async () => {
    answers['/bff/opening-balance-changes'] = {
      content: [
        {
          student: person('00156', 'Chebbi', 'Adam'),
          at: '2026-12-31T10:20:00Z',
          by: BY,
          source: 'EXCEL',
          kindBefore: 'OWED',
          amountBefore: '560.000',
          kindAfter: null,
          amountAfter: null,
        },
      ],
      page: { number: 0, size: 100, totalElements: 1, totalPages: 1 },
    };
    show();
    await userEvent.setup().click(screen.getByTestId('opening-history'));
    const change = await screen.findByTestId('opening-change');
    expect(plain(change)).toContain('Reste dû 560,000 → aucun solde');
    expect(plain(change)).toContain('fichier Excel');
    expect(asked.at(-1)).toEqual({
      path: '/bff/opening-balance-changes',
      body: { establishmentId: 'e1', classId: 'c1' },
    });
  });

  it('in Arabic', () => {
    show('ar');
    expect(screen.getByTestId('opening-title')).toHaveTextContent('الرصيد الافتتاحي');
    expect(plain(line('00156'))).toContain('متأخر');
  });

  it('is closed while the prices are not active (AC-5)', () => {
    renderWithIntl(<OpeningClosed planLink="/fee-plan?establishment=e1" />);
    expect(screen.getByRole('link', { name: 'Ouvrir les tarifs' })).toHaveAttribute(
      'href',
      '/fee-plan?establishment=e1',
    );
  });
});

describe('Excel file (AC-23 to AC-31)', () => {
  const fileRow = (over: Partial<FileRow>): FileRow => ({
    line: 3,
    matricule: '00214',
    name: 'Ayari Yasmine',
    student: person('00214', 'Ayari', 'Yasmine'),
    problems: [],
    empty: false,
    monthly: '280.000',
    months: [
      { month: '2026-11', counts: true, received: '280.000' },
      { month: '2026-12', counts: true, received: null },
    ],
    otherOwed: null,
    paidAhead: null,
    unreadable: [],
    kind: 'OWED',
    amount: '280.000',
    version: null,
    current: null,
    ...over,
  });
  const PREVIEW: FilePreview = {
    fileName: 'soldes.xlsx',
    firstMonth: '2027-01',
    rows: [
      fileRow({}),
      fileRow({
        line: 4,
        matricule: '00198',
        student: person('00198', 'Gharbi', 'Skander'),
        problems: ['AMOUNT'],
        months: [{ month: '2026-12', counts: true, received: null, unreadable: '28O' }],
        kind: null,
        amount: null,
      }),
      fileRow({
        line: 5,
        matricule: '00999',
        name: 'Hamdi Farah',
        student: null,
        problems: ['UNKNOWN_STUDENT'],
      }),
      fileRow({
        line: 6,
        matricule: '00243',
        student: person('00243', 'Dridi', 'Lina'),
        empty: true,
        months: [{ month: '2026-12', counts: true, received: null }],
        kind: null,
        amount: null,
      }),
      fileRow({
        line: 7,
        matricule: '00156',
        student: person('00156', 'Chebbi', 'Adam'),
        version: 2,
        current: LIST.students[2].balance,
        paidAhead: '900.000',
      }),
    ],
  };
  const wizard = (isOwner = true, locale: 'fr' | 'ar' = 'fr') =>
    renderWithIntl(
      <FileWizard
        tenantId="t1"
        establishmentId="e1"
        academicYearId="y1"
        yearStart="2026-09"
        firstMonth="2027-01"
        classes={[{ id: 'c1', name: '7B1' }]}
        isOwner={isOwner}
        action={save}
      />,
      locale,
    );
  const send = async (user: ReturnType<typeof userEvent.setup>, name = 'soldes.xlsx') => {
    await user.upload(
      screen.getByTestId('opening-file'),
      new File(['x'], name, {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
    await user.click(screen.getByTestId('opening-read'));
  };
  const fileLine = (n: number) =>
    screen.getAllByTestId('opening-file-line').find((l) => l.dataset.line === String(n))!;

  it('downloads the file of a class, in the language of the page', async () => {
    const create = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    answers['/bff/opening-balance-files'] = new Response('file');
    wizard();
    expect(plain(screen.getByTestId('opening-file-page'))).toContain(
      'de septembre 2026 à décembre 2026',
    );
    await choose(screen.getByTestId('opening-file-class'), 'c1');
    await userEvent.setup().click(screen.getByTestId('opening-download'));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(asked[0].body).toEqual({ establishmentId: 'e1', schoolClassId: 'c1', language: 'FR' });
  });

  it('a file made for another first month is refused with a clear message', async () => {
    answers['/bff/opening-balance-file-previews'] = () =>
      Response.json(
        { code: 'request.invalid', fieldErrors: { file: 'openingBalance.otherStart' } },
        { status: 400 },
      );
    const user = userEvent.setup();
    wizard();
    await user.click(screen.getByTestId('opening-read'));
    expect(screen.getByTestId('opening-file-error')).toHaveTextContent('Choisissez d’abord');
    await send(user);
    await waitFor(() =>
      expect(screen.getByTestId('opening-file-error')).toHaveTextContent('janvier 2027'),
    );
  });

  it('from the file to the saved balances: nothing is saved before every answer', async () => {
    answers['/bff/opening-balance-file-previews'] = PREVIEW;
    const user = userEvent.setup();
    wizard();
    await send(user);
    await screen.findByTestId('opening-check');
    expect(
      within(screen.getByTestId('opening-group-fix')).getAllByTestId('opening-file-line'),
    ).toHaveLength(2);
    expect(plain(fileLine(3))).toContain('2 × 280,000 − 280,000 reçus');
    expect(plain(screen.getByTestId('opening-totals'))).toContain('Reste dû : 560,000 DT');

    await user.click(screen.getByTestId('opening-file-save'));
    expect(save).not.toHaveBeenCalled();
    const todos = screen.getByTestId('opening-todos');
    expect(todos).toHaveTextContent('3 choses à faire');
    expect(
      within(todos)
        .getAllByRole('link')
        .map((a) => plain(a)),
    ).toEqual(['Gharbi Skander : montant', 'Hamdi Farah : matricule', 'Dridi Lina : réponse']);

    const cell = within(fileLine(4)).getByTestId('opening-cell-2026-12');
    await user.clear(cell);
    await user.type(cell, '280');
    await user.click(within(fileLine(5)).getByTestId('opening-leave-out'));
    await user.click(within(fileLine(6)).getByTestId('opening-answer-NOTHING_PAID'));
    expect(screen.getByTestId('opening-file-left')).toHaveTextContent('2 soldes à enregistrer');
    await user.click(within(fileLine(7)).getByTestId('opening-replace'));

    await user.click(screen.getByTestId('opening-file-save'));
    await screen.findByTestId('opening-file-saved');
    expect(save.mock.calls[0][0]).toMatchObject({
      source: 'EXCEL',
      rows: [
        { studentId: '00214', kind: 'OWED', amount: '280.000' },
        { studentId: '00243', kind: 'OWED', amount: '280.000' },
        { studentId: '00156', version: 2, kind: 'PAID_AHEAD', amount: '620.000' },
      ],
    });
    expect(screen.getByText('3 soldes sont enregistrés.')).toBeInTheDocument();
    const left = screen.getAllByTestId('opening-left-line');
    expect(left).toHaveLength(1);
    expect(left[0]).toHaveTextContent('Hamdi Farah');
    expect(left[0]).toHaveTextContent('Ce matricule n’existe pas');
    // Names of minors do not stay in the browser.
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain('Hamdi');
  });

  it('the DIRECTOR sees no total (AC-22), and the draft survives a reload', async () => {
    answers['/bff/opening-balance-file-previews'] = PREVIEW;
    const { unmount } = wizard(false);
    await send(userEvent.setup());
    await screen.findByTestId('opening-check');
    expect(screen.queryByTestId('opening-totals')).toBeNull();
    expect(screen.getByTestId('opening-n-owed')).toHaveTextContent('2');
    unmount();
    wizard(false, 'ar');
    expect(await screen.findByTestId('opening-check')).toBeInTheDocument();
    expect(screen.getByTestId('opening-file-title')).toHaveTextContent('التثبت قبل الحفظ');
  });

  it('balances that changed since: named, nothing saved', async () => {
    save.mockResolvedValue({
      ok: false,
      code: 'resource.conflict',
      fieldErrors: { 'rows[0]': 'resource.conflict' },
    });
    answers['/bff/opening-balance-file-previews'] = { ...PREVIEW, rows: [PREVIEW.rows[0]] };
    const user = userEvent.setup();
    wizard();
    await send(user);
    await screen.findByTestId('opening-check');
    await user.click(screen.getByTestId('opening-file-save'));
    expect(await screen.findByTestId('opening-refused')).toHaveTextContent('Ayari Yasmine');
    expect(screen.getByTestId('opening-check')).toBeInTheDocument();
  });
});

describe('on the page of the student (AC-6, AC-11)', () => {
  const base = { recordedAt: '2026-12-31T09:00:00Z', recordedBy: BY };
  it('a debt from before, late', () => {
    renderWithIntl(
      <OpeningBalanceNote
        balance={{
          ...base,
          kind: 'OWED',
          amount: '560.000',
          left: '560.000',
          dueDate: '2026-12-31',
          label: 'LATE',
        }}
        editHref="/x"
      />,
    );
    const note = plain(screen.getByTestId('opening-balance'));
    expect(note).toContain('Solde d’ouverture');
    expect(note).toContain('En retard');
    expect(note).toContain('Saisi par Salma B. le 31/12/2026');
    expect(screen.getByTestId('opening-balance-edit')).toHaveAttribute('href', '/x');
  });

  it('money paid before MySchool', () => {
    renderWithIntl(
      <OpeningBalanceNote
        balance={{ ...base, kind: 'PAID_AHEAD', amount: '840.000', left: '0.000' }}
      />,
      'ar',
    );
    expect(plain(screen.getByTestId('opening-balance'))).toContain('مدفوع قبل MySchool');
  });
});
