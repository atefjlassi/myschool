import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import type { UserEstablishment } from '@/features/students/access';
import { isUuid, requireStudentsAccess, type StudentsAccess } from '@/features/students/data';
import { apiFor } from '@/lib/api/client';
import { apiError } from '@/lib/api/problem';
import type { Session } from '@/lib/auth/session';
import { isPlainDate, todayInTunis } from '@/lib/dates';
import {
  type CashDesk,
  type FamilyAccount,
  METHODS,
  type Payment,
  type PaymentFilters,
  type PaymentListItem,
  type PaymentPage,
  type PaymentReversal,
  type PaymentReversalPage,
  type PaymentsTab,
  STATUSES,
} from './types';

/**
 * Server reads of the payment screens (F-105). Access is that of the students: the four staff roles,
 * in their establishments (AC-57); the API is the gate.
 */
type Search = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export const LIST_SIZE = 25;

/** The establishment asked in the URL, else the first one of the user. */
export const chosenEstablishment = (access: StudentsAccess, asked: unknown) =>
  access.establishments.find((e) => e.id === asked) ?? access.establishments[0] ?? null;

/** Who may open the settings of the establishment (AC-52), and who must ask. */
export const leads = (e: UserEstablishment | null | undefined) =>
  !!e?.roles.some((r) => r === 'OWNER' || r === 'DIRECTOR');

export function paymentFilters(sp: Search): PaymentFilters {
  const [from, to, method, status, person] = [sp.from, sp.to, sp.method, sp.status, sp.person].map(
    one,
  );
  const page = Number(one(sp.page) ?? 0);
  return {
    from: isPlainDate(from) ? from : undefined,
    to: isPlainDate(to) ? to : undefined,
    method: METHODS.find((m) => m === method),
    status: STATUSES.find((s) => s === status),
    person: isUuid(person) ? person : undefined,
    page: Number.isInteger(page) && page > 0 ? page : 0,
  };
}

async function listPayments(
  session: Session,
  establishmentId: string,
  filters: PaymentFilters,
): Promise<PaymentPage> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/payments',
    {
      params: { path: { establishmentId }, query: { ...filters, size: LIST_SIZE } },
      cache: 'no-store',
    },
  );
  if (!data) throw apiError('GET …/payments', response, error);
  return data;
}

async function listReversals(
  session: Session,
  establishmentId: string,
  { from, to, person, page }: PaymentFilters,
): Promise<PaymentReversalPage> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/payment-reversals',
    {
      params: { path: { establishmentId }, query: { from, to, person, page, size: LIST_SIZE } },
      cache: 'no-store',
    },
  );
  if (!data) throw apiError('GET …/payment-reversals', response, error);
  return data;
}

async function getCashDesk(
  session: Session,
  establishmentId: string,
  day: string,
): Promise<CashDesk> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/cash-desk',
    { params: { path: { establishmentId }, query: { day } }, cache: 'no-store' },
  );
  if (!data) throw apiError('GET …/cash-desk', response, error);
  return data;
}

/** A list that failed to load is `null`: the page says so and stays usable. */
async function settle<T>(what: string, load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (e) {
    unstable_rethrow(e);
    console.error(`Failed to load ${what}`, e instanceof Error ? e.name : 'error');
    return null;
  }
}

const TABS: readonly PaymentsTab[] = ['grid', 'late', 'cheques', 'payments', 'reversals', 'desk'];
/** Of the list of payments: a link of before F-106 with one of them still opens the list. */
const LIST_FILTERS = ['from', 'to', 'method', 'status', 'person', 'page'];
export const paymentsTab = (sp: Search): PaymentsTab =>
  TABS.find((t) => t === one(sp.tab)) ?? (LIST_FILTERS.some((f) => sp[f]) ? 'payments' : 'grid');

/** "Paiements": one of the tabs of an establishment. Those of F-106 load in `tracking/data`. */
export async function loadPaymentsPage(sp: Search) {
  const access = await requireStudentsAccess();
  const establishment = chosenEstablishment(access, one(sp.establishment));
  const tab = paymentsTab(sp);
  const today = todayInTunis();
  const askedDay = one(sp.day);
  const day = isPlainDate(askedDay) && askedDay < today ? askedDay : today;
  const filters = paymentFilters(sp);
  const base = { access, establishment, tab, today, day, filters };
  const none = { payments: null, reversals: null, desk: null };
  if (!establishment) return { ...base, ...none };
  const { session } = access;
  const { id } = establishment;
  return {
    ...base,
    ...none,
    ...(tab === 'payments' && {
      payments: await settle('the payments', () => listPayments(session, id, filters)),
    }),
    ...(tab === 'reversals' && {
      reversals: await settle('the reversals', () => listReversals(session, id, filters)),
    }),
    ...(tab === 'desk' && {
      desk: await settle('the cash desk', () => getCashDesk(session, id, day)),
    }),
  };
}

/** What a family owes here; `null` = unknown to this establishment. */
export async function getFamilyAccount(
  session: Session,
  establishmentId: string,
  familyId: string,
): Promise<FamilyAccount | null> {
  if (!isUuid(familyId)) return null;
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/family-accounts/{familyId}',
    { params: { path: { establishmentId, familyId } }, cache: 'no-store' },
  );
  if (response.status === 404) return null;
  if (!data) throw apiError('GET …/family-accounts/{id}', response, error);
  return data;
}

/** A payment or a refund with the school that received or paid it. */
export type InSchool<T> = T & { establishment: UserEstablishment };
export type FamilyMoney = {
  /** One per school with a balance: what is due, and who may use the credit. Empty: not loaded. */
  accounts: FamilyAccount[];
  /** `null`: failed to load. */
  payments: Array<InSchool<PaymentListItem>> | null;
  refunds: Array<InSchool<PaymentReversal>>;
};
const LAST = 4;

/** Credit and last payments of a family, in the schools of the user (F-105 screen 8b). */
export async function loadFamilyMoney(
  access: StudentsAccess,
  familyId: string,
  balances: ReadonlyArray<{ establishment: { id: string } }>,
): Promise<FamilyMoney> {
  const { session } = access;
  const schools = access.establishments.filter((e) =>
    balances.some((b) => b.establishment.id === e.id),
  );
  const query = { family: familyId, page: 0 };
  const [accounts, payments, refunds] = await Promise.all([
    settle('the accounts of a family', () =>
      Promise.all(balances.map((b) => getFamilyAccount(session, b.establishment.id, familyId))),
    ),
    settle('the payments of a family', () =>
      Promise.all(
        schools.map(async (establishment) => {
          const { data, error, response } = await apiFor(session).GET(
            '/api/v1/establishments/{establishmentId}/payments',
            {
              params: {
                path: { establishmentId: establishment.id },
                query: { ...query, size: LAST },
              },
              cache: 'no-store',
            },
          );
          if (!data) throw apiError('GET …/payments', response, error);
          return data.content.map((p) => ({ ...p, establishment }));
        }),
      ),
    ),
    settle('the refunds of a family', () =>
      Promise.all(
        schools.map(async (establishment) => {
          const { data, error, response } = await apiFor(session).GET(
            '/api/v1/establishments/{establishmentId}/payment-reversals',
            {
              params: {
                path: { establishmentId: establishment.id },
                query: { ...query, size: LIST_SIZE },
              },
              cache: 'no-store',
            },
          );
          if (!data) throw apiError('GET …/payment-reversals', response, error);
          return data.content
            .filter((r) => r.type === 'REFUND')
            .map((r) => ({ ...r, establishment }));
        }),
      ),
    ),
  ]);
  return {
    accounts: (accounts ?? []).filter((a) => a !== null),
    payments:
      payments
        ?.flat()
        .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
        .slice(0, LAST) ?? null,
    refunds: (refunds ?? [])
      .flat()
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, LAST),
  };
}

/** A payment with who may do what around it, or `null` → 404 page. */
export async function loadPayment(path: { establishmentId: string; paymentId: string }) {
  const access = await requireStudentsAccess();
  const establishment = access.establishments.find((e) => e.id === path.establishmentId);
  if (!establishment || !isUuid(path.paymentId)) return null;
  const { data, error, response } = await apiFor(access.session).GET(
    '/api/v1/establishments/{establishmentId}/payments/{paymentId}',
    { params: { path }, cache: 'no-store' },
  );
  if (response.status === 404) return null;
  if (!data) throw apiError('GET …/payments/{id}', response, error);
  const payment: Payment = data;
  return { access, establishment, payment };
}
