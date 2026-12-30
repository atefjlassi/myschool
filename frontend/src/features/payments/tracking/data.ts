import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { getClassOverview, listYears } from '@/features/enrollment/data';
import type { ClassOverviewLevel } from '@/features/enrollment/types';
import { currentYear } from '@/features/setup/current-year';
import type { UserEstablishment } from '@/features/students/access';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import type { Session } from '@/lib/auth/session';
import { todayInTunis } from '@/lib/dates';
import type {
  ChequePage,
  GridTotals,
  LateFamilyPage,
  MoneyOverview,
  MoneyTotals,
  PaymentGrid,
} from '../types';
import { type ChequeFilters, type GridPlace, type LateFilters, lateQuery } from './filters';

/**
 * Server reads of the payment table, "Impayés" and "Chèques et traites" (F-106). The totals of the
 * school are asked for the OWNER only: the API refuses them to the others (AC-31).
 */
export const TRACKING_SIZE = 25;

export const owns = (e: UserEstablishment) => e.roles.includes('OWNER');

/** A part that failed to load is `null`: the page says so and stays usable. */
async function settle<T>(what: string, load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (e) {
    unstable_rethrow(e);
    console.error(`Failed to load ${what}`, e instanceof Error ? e.name : 'error');
    return null;
  }
}

const fresh = { cache: 'no-store' } as const;

export const getMoneyOverview = (session: Session, establishmentId: string) =>
  settle('the payment numbers', async (): Promise<MoneyOverview> => {
    const { data, error, response } = await apiFor(session).GET(
      '/api/v1/establishments/{establishmentId}/money-overview',
      { params: { path: { establishmentId } }, ...fresh },
    );
    if (!data) throw apiError('GET …/money-overview', response, error);
    return data;
  });

/** With `filters`: also the total of the lines found. */
export const getMoneyTotals = (
  session: Session,
  establishmentId: string,
  filters?: Omit<LateFilters, 'sort' | 'page'>,
) =>
  settle('the payment totals', async (): Promise<MoneyTotals> => {
    const { data, error, response } = await apiFor(session).GET(
      '/api/v1/establishments/{establishmentId}/money-totals',
      {
        params: { path: { establishmentId }, query: filters ? lateQuery(filters) : {} },
        ...fresh,
      },
    );
    if (!data) throw apiError('GET …/money-totals', response, error);
    return data;
  });

export type PlaceOption = { id: string; label: string };
export type LevelOption = {
  id: string;
  labelFr: string;
  labelAr: string;
  students: number;
  classes: PlaceOption[];
};

const levelOption = ({ level, classes, withoutClassCount }: ClassOverviewLevel): LevelOption => ({
  id: level.id,
  labelFr: level.labelFr,
  labelAr: level.labelAr,
  students: withoutClassCount + classes.reduce((n, c) => n + c.studentCount, 0),
  classes: classes.map((c) => ({ id: c.id, label: c.name })),
});

/** "Suivi par classe": the level or class asked, else the first level with students. */
export async function loadGrid(
  session: Session,
  establishment: UserEstablishment,
  asked: GridPlace,
) {
  const { id: establishmentId } = establishment;
  const years = await listYears(session, establishmentId);
  const year = years.find((y) => y.id === asked.year) ?? currentYear(years, todayInTunis());
  const yearOptions = years.map((y) => ({ id: y.id, label: y.label }));
  const none = { years: yearOptions, levels: [], grid: null, totals: null, failed: false };
  if (!year) return { ...none, place: {} as GridPlace };
  const overview = await getClassOverview(session, establishmentId, year.id);
  const levels = (overview?.levels ?? []).map(levelOption);
  const level =
    levels.find((l) => l.id === asked.level) ??
    levels.find((l) => l.classes.some((c) => c.id === asked.schoolClass)) ??
    levels.find((l) => l.students > 0) ??
    levels[0];
  if (!level) return { ...none, place: { year: year.id } as GridPlace };
  const schoolClass = level.classes.find((c) => c.id === asked.schoolClass)?.id;
  const options = {
    params: {
      path: { establishmentId, academicYearId: year.id },
      query: { offeredLevelId: level.id, schoolClassId: schoolClass },
    },
    ...fresh,
  };
  const [grid, totals] = await Promise.all([
    settle('the payment table', async (): Promise<PaymentGrid> => {
      const { data, error, response } = await apiFor(session).GET(
        '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/payment-grid',
        options,
      );
      if (!data) throw apiError('GET …/payment-grid', response, error);
      return data;
    }),
    owns(establishment)
      ? settle('the totals of a class', async (): Promise<GridTotals> => {
          const { data, error, response } = await apiFor(session).GET(
            '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/payment-grid/totals',
            options,
          );
          if (!data) throw apiError('GET …/payment-grid/totals', response, error);
          return data;
        })
      : null,
  ]);
  return {
    years: yearOptions,
    levels,
    place: { year: year.id, level: level.id, schoolClass } as GridPlace,
    grid,
    totals,
    failed: grid === null,
  };
}

/** A page past the end, for example after "Back": the last page there is now; `null`: it exists. */
const lastPage = (
  found: { content: readonly unknown[]; page: { totalPages: number } } | null,
  asked: number,
): number | null =>
  found && found.content.length === 0 && asked > 0 && asked >= found.page.totalPages
    ? Math.max(found.page.totalPages - 1, 0)
    : null;

/** "Impayés", with the levels and classes of the current year for its filters (AC-14). */
export async function loadLate(
  session: Session,
  establishment: UserEstablishment,
  filters: LateFilters,
): Promise<{ families: LateFamilyPage | null; totals: MoneyTotals | null; levels: LevelOption[] }> {
  const { id: establishmentId } = establishment;
  const { sort, page, ...applied } = filters;
  const [families, totals, levels] = await Promise.all([
    settle('the late families', async (): Promise<LateFamilyPage> => {
      const { data, error, response } = await apiFor(session).GET(
        '/api/v1/establishments/{establishmentId}/late-families',
        {
          params: {
            path: { establishmentId },
            query: { ...lateQuery(applied), sort, page, size: TRACKING_SIZE },
          },
          ...fresh,
        },
      );
      if (!data) throw apiError('GET …/late-families', response, error);
      return data;
    }),
    owns(establishment) ? getMoneyTotals(session, establishmentId, applied) : null,
    settle('the classes', async () => {
      const year = currentYear(await listYears(session, establishmentId), todayInTunis());
      const overview = year && (await getClassOverview(session, establishmentId, year.id));
      return (overview?.levels ?? []).map(levelOption);
    }),
  ]);
  const last = lastPage(families, page);
  if (last !== null) return loadLate(session, establishment, { ...filters, page: last });
  return { families, totals, levels: levels ?? [] };
}

export async function loadCheques(
  session: Session,
  establishment: UserEstablishment,
  filters: ChequeFilters,
): Promise<{ cheques: ChequePage | null; totals: MoneyTotals | null }> {
  const { id: establishmentId } = establishment;
  const [cheques, totals] = await Promise.all([
    settle('the cheques', async (): Promise<ChequePage> => {
      const { data, error, response } = await apiFor(session).GET(
        '/api/v1/establishments/{establishmentId}/cheques',
        {
          params: { path: { establishmentId }, query: { ...filters, size: TRACKING_SIZE } },
          ...fresh,
        },
      );
      if (!data) throw apiError('GET …/cheques', response, error);
      return data;
    }),
    owns(establishment) ? getMoneyTotals(session, establishmentId) : null,
  ]);
  const last = lastPage(cheques, filters.page);
  if (last !== null) return loadCheques(session, establishment, { ...filters, page: last });
  return { cheques, totals };
}

/** One card of the home page: numbers for everybody, amounts for the OWNER (AC-32, AC-33). */
export type HomeMoney = {
  establishment: UserEstablishment;
  overview: MoneyOverview | null;
  totals: MoneyTotals | null;
};

export const loadHomeMoney = (
  session: Session,
  establishments: readonly UserEstablishment[],
): Promise<HomeMoney[]> =>
  Promise.all(
    establishments.map(async (establishment) => {
      const [overview, totals] = await Promise.all([
        getMoneyOverview(session, establishment.id),
        owns(establishment) ? getMoneyTotals(session, establishment.id) : null,
      ]);
      return { establishment, overview, totals };
    }),
  );
