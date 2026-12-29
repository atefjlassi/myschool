import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudentListItem } from '@/features/students/types';
import type { Session } from '@/lib/auth/session';
import { renderWithIntl } from '../../../test/intl';
import { getHomeData, type HomeData } from './data';
import { HomeDashboard } from './HomeDashboard';

const api = vi.hoisted(() => ({ listStudents: vi.fn(), listFamilies: vi.fn(), get: vi.fn() }));
vi.mock('@/features/students/data', () => ({
  listStudents: api.listStudents,
  listFamilies: api.listFamilies,
}));
vi.mock('@/lib/api/client', () => ({ apiFor: () => ({ GET: api.get }) }));
vi.mock('next/navigation', () => ({
  unstable_rethrow: (e: unknown) => {
    if (e instanceof Error && e.message === 'NEXT_REDIRECT') throw e;
  },
}));
vi.mock('@/i18n/navigation', () => ({
  Link: (props: React.ComponentProps<'a'> & { prefetch?: boolean; scroll?: boolean }) => {
    const anchor = { ...props };
    delete anchor.prefetch;
    delete anchor.scroll;
    return <a {...anchor} />;
  },
  useRouter: () => ({ push: vi.fn() }),
}));

const STUDENT: StudentListItem = {
  id: 's1',
  familyId: 'f1',
  matricule: '00132',
  lastNameFr: 'Ben Salah',
  firstNameFr: 'Yassine',
  status: 'ACTIVE',
  establishment: { id: 'e1', nameFr: 'Collège – Ennasr' },
  age: 12,
  // 23:30 UTC on the 21st is already the 22nd in Tunis.
  createdAt: '2026-12-21T23:30:00Z',
  documentGaps: ['NAME_AR'],
};
const COUNTS = { active: 132, incomplete: 7, archived: 8, all: 140, withoutClass: 3 };
const DATA: HomeData = {
  counts: COUNTS,
  latest: [STUDENT],
  incomplete: [STUDENT],
  familyCount: 96,
  classCount: 14,
  academicYearLabel: '2026-2027',
};

function renderHome(
  data: Partial<HomeData> = {},
  props: Partial<React.ComponentProps<typeof HomeDashboard>> = {},
  locale: 'fr' | 'ar' = 'fr',
) {
  return renderWithIntl(
    <HomeDashboard
      name="Nadia Ben Amor"
      data={{ ...DATA, ...data }}
      canWrite
      canPay
      showEstablishment
      today="2026-12-22"
      {...props}
    />,
    locale,
  );
}

describe('HomeDashboard (AC-37)', () => {
  it('fr: date, daily actions, what waits, the school in figures, latest registrations', () => {
    renderHome();
    expect(screen.getByTestId('home-welcome')).toHaveTextContent('Bonjour Nadia Ben Amor');
    expect(screen.getByTestId('home-date')).toHaveTextContent('mardi 22 décembre 2026');
    expect(screen.getByTestId('home-school')).toHaveTextContent(/Année scolaire \S?2026-2027/);
    expect(screen.getByTestId('home-new')).toHaveAttribute('href', '/students/new');
    expect(screen.getByTestId('home-pay')).toHaveAttribute('href', '/payments/new');
    expect(screen.getByTestId('home-count-students')).toHaveTextContent('132');
    expect(screen.getByTestId('home-count-families')).toHaveTextContent('96');
    expect(screen.getByTestId('home-count-classes')).toHaveTextContent('14');
    expect(screen.getByTestId('home-count-incomplete')).toHaveTextContent('7');
    expect(screen.getByTestId('home-count-without-class')).toHaveTextContent('3');
    expect(screen.getByRole('link', { name: 'Les placer' })).toHaveAttribute('href', '/classes');
    expect(screen.getByTestId('home-latest-row')).toHaveTextContent('Non inscrit');
    expect(screen.getByTestId('home-latest-row')).toHaveTextContent('22/12/2026');
    expect(screen.getByTestId('home-incomplete-row')).toHaveTextContent('Nom arabe manquant');
    expect(screen.getByTestId('home-incomplete')).toHaveTextContent('À faire10');
    expect(screen.getByText(/fiches incomplètes/)).toHaveTextContent('7 fiches incomplètes');
    expect(screen.getByText(/élèves sans classe/)).toHaveTextContent('3 élèves sans classe');
    expect(screen.getByRole('link', { name: 'Compléter' })).toHaveAttribute(
      'href',
      '/students?status=INCOMPLETE',
    );
    expect(screen.queryByTestId('home-error')).not.toBeInTheDocument();
  });

  it('ar: the search is a plain form to the Arabic student list', () => {
    renderHome({}, {}, 'ar');
    const form = screen.getByRole('search');
    expect(form).toHaveAttribute('action', '/ar/students');
    expect(form).toHaveAttribute('method', 'get');
    expect(screen.getByTestId('home-search')).toHaveAttribute('name', 'q');
    expect(screen.getByText(/من الملفات منقوصة/)).toHaveTextContent('7 من الملفات منقوصة');
    expect(screen.getByRole('link', { name: 'إكمال الملفات' })).toBeInTheDocument();
  });

  it('accountant: takes payments and may open the classes, but registers and places nobody', () => {
    renderHome({}, { canWrite: false });
    expect(screen.queryByTestId('home-new')).not.toBeInTheDocument();
    expect(screen.getByTestId('home-pay')).toBeInTheDocument();
    expect(screen.getByTestId('home-count-classes')).toHaveTextContent('14');
    expect(screen.getAllByRole('link', { name: 'Voir les classes' })[0]).toHaveAttribute(
      'href',
      '/classes',
    );
    expect(screen.queryByRole('link', { name: 'Les placer' })).not.toBeInTheDocument();
  });

  it('no student yet: the empty card replaces the figures', () => {
    renderHome({
      counts: { active: 0, incomplete: 0, archived: 0, all: 0, withoutClass: 0 },
      latest: [],
      incomplete: [],
      familyCount: 0,
    });
    expect(screen.getByTestId('home-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('home-count-students')).not.toBeInTheDocument();
    expect(screen.getByTestId('home-new')).toBeInTheDocument();
    expect(screen.queryByRole('search')).not.toBeInTheDocument();
    expect(screen.queryByTestId('home-pay')).not.toBeInTheDocument();
  });

  it('secretary of a school not set up yet: told to wait for the setup', () => {
    const counts = { active: 0, incomplete: 0, archived: 0, all: 0, withoutClass: 0 };
    renderHome({ counts }, { canWrite: false, awaitingSetup: true });
    expect(screen.getByTestId('home-empty')).toHaveTextContent(
      'Vous pourrez inscrire vos élèves dès que votre école sera configurée.',
    );
  });

  it('a missing part shows a dash and a notice, the rest stays', () => {
    renderHome({ familyCount: null });
    expect(screen.getByTestId('home-count-families')).toHaveTextContent('—');
    expect(screen.getByTestId('home-count-students')).toHaveTextContent('132');
    expect(screen.getByTestId('home-error')).toBeInTheDocument();
  });

  it('nothing waits: says so', () => {
    renderHome({ counts: { ...COUNTS, incomplete: 0, withoutClass: 0 }, incomplete: [] });
    expect(screen.getByTestId('home-incomplete')).toHaveTextContent(
      'Rien à faire : les fiches sont complètes et tous les élèves inscrits ont une classe.',
    );
  });

  it('without the counts, does not say that nothing waits', () => {
    renderHome({ counts: null, latest: null, incomplete: null });
    expect(screen.queryByTestId('home-incomplete')).not.toBeInTheDocument();
    expect(screen.getByTestId('home-count-students')).toHaveTextContent('—');
    expect(screen.getByTestId('home-error')).toBeInTheDocument();
  });
});

describe('getHomeData', () => {
  const session = {} as Session;
  beforeEach(() => {
    api.listStudents.mockReset().mockResolvedValue({ content: [STUDENT], counts: COUNTS });
    api.listFamilies.mockReset().mockResolvedValue({
      content: [],
      counts: { withActiveStudents: 96, incomplete: 4, withoutActiveStudent: 5 },
    });
    api.get.mockReset().mockResolvedValue({
      data: { academicYearLabel: '2026-2027', activeClassCount: 14 },
      response: { status: 200 },
    });
  });

  it('asks for the 5 newest and the first 3 incomplete', async () => {
    await expect(getHomeData(session, 'fr')).resolves.toEqual(DATA);
    expect(api.listStudents).toHaveBeenCalledWith(session, { tab: 'ACTIVE', page: 0 }, 'fr', {
      size: 5,
      sort: 'createdAt,desc',
    });
    expect(api.listStudents).toHaveBeenCalledWith(session, { tab: 'INCOMPLETE', page: 0 }, 'fr', {
      size: 3,
    });
  });

  it('one failure leaves the other parts', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    api.listFamilies.mockRejectedValue(new Error('boom'));
    await expect(getHomeData(session, 'fr')).resolves.toEqual({ ...DATA, familyCount: null });
  });

  it('a login redirect is not swallowed', async () => {
    api.listFamilies.mockRejectedValue(new Error('NEXT_REDIRECT'));
    await expect(getHomeData(session, 'fr')).rejects.toThrow('NEXT_REDIRECT');
  });
});
