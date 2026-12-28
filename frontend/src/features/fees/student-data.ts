import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { getClassOverview, listEnrollments, listYears } from '@/features/enrollment/data';
import type { EnrollmentList } from '@/features/enrollment/types';
import { currentYear } from '@/features/setup/current-year';
import type { UserEstablishment } from '@/features/students/access';
import { isUuid, requireStudentsAccess, type StudentsAccess } from '@/features/students/data';
import { displayName, establishmentName } from '@/features/students/names';
import type { FamilyDetail, StudentDetail } from '@/features/students/types';
import { apiFor } from '@/lib/api/client';
import { ApiError, apiError } from '@/lib/api/problem';
import type { Session } from '@/lib/auth/session';
import { todayInTunis } from '@/lib/dates';
import { getFeePlan } from './data';
import { monthsOf } from './plan';
import { withEnrollments } from './student';
import type {
  DiscountChild,
  FamilyFees,
  Fee,
  FeePlan,
  FeeReviewPage,
  FeeTodo,
  ServiceRef,
  StudentFeeRef,
  StudentFees,
  Subscription,
} from './types';
import { type StripMonth, yearStrip } from './year-strip';

/** Server reads of the student fee screens (F-104 part E). */

const manages = (e?: UserEstablishment) =>
  e?.roles.some((r) => r === 'OWNER' || r === 'DIRECTOR') ?? false;
const subscribes = (e?: UserEstablishment) => manages(e) || !!e?.roles.includes('SECRETARY');

async function getStudentFees(session: Session, path: StudentFeeRef): Promise<StudentFees | null> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/student-fees/{studentId}',
    { params: { path }, cache: 'no-store' },
  );
  if (response.status === 404) return null;
  if (!data) throw apiError('GET …/student-fees/{id}', response, error);
  return data;
}

async function getFamilyFees(session: Session, familyId: string): Promise<FamilyFees> {
  const { data, error, response } = await apiFor(session).GET('/api/v1/families/{familyId}/fees', {
    params: { path: { familyId } },
    cache: 'no-store',
  });
  if (!data) throw apiError('GET /api/v1/families/{id}/fees', response, error);
  return data;
}

async function listServices(session: Session, establishmentId: string): Promise<ServiceRef[]> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/school-services',
    { params: { path: { establishmentId } }, cache: 'no-store' },
  );
  if (!data) throw apiError('GET …/school-services', response, error);
  return data.content.map(({ id, nameFr, nameAr, active }) => ({ id, nameFr, nameAr, active }));
}

/** A part of a page that failed to load is `null`: it says so, the rest stays. */
async function settle<T>(what: string, load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (e) {
    unstable_rethrow(e);
    console.error(`Failed to load ${what}`, e instanceof Error ? e.message : e);
    return null;
  }
}

// ------------------------------------------------------------------ student page

/**
 * The school year whose fees the dialogs of the student page change: the running enrollment. And
 * the later years, which an archive removes.
 */
export function runningFees(
  access: Pick<StudentsAccess, 'establishments'>,
  student: StudentDetail,
  enrollments: EnrollmentList | null,
) {
  const content = enrollments?.content ?? [];
  const current = content.find((e) => e.id === student.currentEnrollment?.enrollmentId);
  if (!current) return null;
  return {
    establishmentId: current.establishment.id,
    academicYearId: current.academicYearId,
    laterYears: content
      .filter((e) => !e.endedOn && e.yearEndDate > current.yearEndDate)
      .map((e) => e.academicYearLabel),
    canDecide: manages(access.establishments.find((e) => e.id === current.establishment.id)),
  };
}

export type StudentFeesData = Awaited<ReturnType<typeof loadStudentFees>>;

/**
 * Tab "Frais": the enrollment asked in the URL, by default the running one. An earlier
 * establishment of the student is offered when the user reads it too: what is due there stays (AC-35).
 */
export async function loadStudentFees(
  access: StudentsAccess,
  student: StudentDetail,
  enrollments: EnrollmentList | null,
  asked: unknown,
  locale: string,
) {
  const { session } = access;
  const readable = (enrollments?.content ?? []).filter((e) =>
    access.establishments.some((x) => x.id === e.establishment.id),
  );
  const chosen =
    readable.find((e) => e.id === asked) ??
    readable.find((e) => e.id === student.currentEnrollment?.enrollmentId) ??
    readable[0] ??
    null;
  const choices = readable.map((e) => ({
    id: e.id,
    year: e.academicYearLabel,
    establishment: establishmentName(e.establishment, locale),
  }));
  const failed = enrollments === null;
  if (!chosen) return { failed, choices, chosenId: null, view: null };

  const establishment = access.establishments.find((e) => e.id === chosen.establishment.id);
  const ref = { establishmentId: chosen.establishment.id, academicYearId: chosen.academicYearId };
  const view = await settle('the fees of a student', async () => {
    const [fees, plan, services, years] = await Promise.all([
      getStudentFees(session, { ...ref, studentId: student.id }),
      getFeePlan(session, ref),
      listServices(session, ref.establishmentId),
      listYears(session, ref.establishmentId),
    ]);
    const year = years.find((y) => y.id === ref.academicYearId);
    if (!fees || !year) return null;
    const open = year.endDate >= todayInTunis() && !access.suspended;
    const canManage = fees.canManage && !access.suspended;
    return {
      fees,
      plan,
      services,
      months: monthsOf(year),
      levelId: chosen.placements[0]?.level.id ?? null,
      canSubscribe: open && fees.state !== 'ENDED' && subscribes(establishment),
      /** Discounts and first month: closed with the year (rule 8). Corrections are not. */
      canManage: open && canManage,
      canCorrect: canManage,
      children:
        open && canManage && plan && fees.state !== 'ENDED'
          ? await discountChildren(access, student, plan, year, locale)
          : [],
    };
  });
  return { failed: failed || !view, choices, chosenId: chosen.id, view };
}

/** The same fee in another plan: the same name, else the only one of its kind (never a service). */
function sameFee(fee: Fee, plan: FeePlan): Fee | undefined {
  const known = plan.fees.find((f) => f.id === fee.id);
  if (known) return known;
  const kind = plan.fees.filter((f) => f.kind === fee.kind && !f.stoppedFrom);
  const named = kind.find((f) => f.nameFr.toLowerCase() === fee.nameFr.toLowerCase());
  return named ?? (kind.length === 1 && fee.kind !== 'SERVICE' ? kind[0] : undefined);
}

/** The brothers and sisters with running fees in a school the user manages (AC-28). */
async function discountChildren(
  access: StudentsAccess,
  student: StudentDetail,
  plan: FeePlan,
  year: { startDate: string; endDate: string },
  locale: string,
): Promise<DiscountChild[]> {
  const family = await getFamilyFees(access.session, student.family.id);
  const children = family.children.filter(
    (c) =>
      c.id &&
      c.id !== student.id &&
      c.academicYearId &&
      (c.state === 'CHARGED' || c.state === 'PRICE_MISSING') &&
      manages(access.establishments.find((e) => e.id === c.establishment.id)),
  );
  const found = await Promise.all(
    children.map(async (c) => {
      const ref = { establishmentId: c.establishment.id, academicYearId: c.academicYearId! };
      const [theirs, years] = await Promise.all([
        getFeePlan(access.session, ref),
        listYears(access.session, ref.establishmentId),
      ]);
      // Their current year is not the one of this tab: the months would be wrong for them.
      const their = years.find((y) => y.id === ref.academicYearId);
      if (!their || their.startDate > year.endDate || their.endDate < year.startDate) return null;
      return {
        ...ref,
        studentId: c.id!,
        name: displayName(c, locale, 'natural').text,
        fees: Object.fromEntries(
          plan.fees.flatMap((f) => {
            const same = theirs && sameFee(f, theirs);
            return same ? [[f.id, { id: same.id, rhythm: same.rhythm }]] : [];
          }),
        ),
      };
    }),
  );
  return found.filter((c) => c !== null);
}

/**
 * What a student still owes to a school they left (AC-35): read there, without the student's file.
 * The enrollment instead, when the user still reads the student: the page of the student is better.
 */
export async function loadFormerFees(path: StudentFeeRef) {
  const access = await requireStudentsAccess();
  const school = access.establishments.find((e) => e.id === path.establishmentId);
  if (!school || !isUuid(path.academicYearId) || !isUuid(path.studentId)) return null;
  const enrollments = await listEnrollments(access.session, path.studentId).catch((e: unknown) => {
    unstable_rethrow(e);
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  });
  if (enrollments) {
    const enrollment = enrollments.content.find((e) => e.academicYearId === path.academicYearId);
    return { enrollmentId: enrollment?.id ?? null, view: null };
  }
  const { session } = access;
  const [fees, plan, services] = await Promise.all([
    getStudentFees(session, path),
    getFeePlan(session, path),
    listServices(session, path.establishmentId),
  ]);
  if (!fees) return null;
  const data: StudentFeesData = {
    failed: false,
    choices: [],
    chosenId: path.academicYearId,
    view: {
      fees,
      plan,
      services,
      months: [],
      levelId: '',
      canSubscribe: false,
      canManage: false,
      canCorrect: false,
      children: [],
    },
  };
  return { enrollmentId: null, view: { access, data } };
}

// ------------------------------------------------------------------ family page

export type FamilyFeesData = {
  fees: FamilyFees;
  /** By student, the months of the current year; a child whose fees did not load is missing. */
  strips: Record<string, StripMonth[]>;
  /** Months offered for the staff mark. */
  months: string[];
  /** Plans of the schools the user manages, for their staff discount. */
  plans: Array<{ establishment: string; plan: FeePlan }>;
  canManage: boolean;
};

/** Reads the fees of each child the user may see (few, and no audit event). Never fails. */
async function childStrips(
  session: Session,
  fees: FamilyFees,
): Promise<Record<string, StripMonth[]>> {
  const today = todayInTunis();
  const found = await Promise.all(
    fees.children.map(async (c) => {
      if (!c.inScope || !c.id || !c.academicYearId) return [];
      if (c.state !== 'CHARGED' && c.state !== 'PRICE_MISSING' && c.state !== 'ENDED') return [];
      const path = {
        establishmentId: c.establishment.id,
        academicYearId: c.academicYearId,
        studentId: c.id,
      };
      const theirs = await settle('the months of a child', () => getStudentFees(session, path));
      return theirs ? [[path.studentId, yearStrip(theirs.installments, today)] as const] : [];
    }),
  );
  return Object.fromEntries(found.flat());
}

/** What the staff mark needs: the months and the plans of the schools the user manages. */
async function staffChoices(access: StudentsAccess, fees: FamilyFees, locale: string) {
  const today = todayInTunis();
  const found = await Promise.all(
    access.establishments
      .filter(
        (e) => manages(e) && fees.children.some((c) => c.inScope && c.establishment.id === e.id),
      )
      .map(async (e) => {
        const year = currentYear(await listYears(access.session, e.id), today);
        const plan =
          year &&
          (await getFeePlan(access.session, { establishmentId: e.id, academicYearId: year.id }));
        return {
          months: year ? monthsOf(year) : [],
          establishment: establishmentName(e, locale),
          plan,
        };
      }),
  );
  return {
    months: [...new Set(found.flatMap((x) => x.months))].sort(),
    plans: found.flatMap(({ establishment, plan }) => (plan ? [{ establishment, plan }] : [])),
  };
}

export async function loadFamilyFees(
  access: StudentsAccess,
  family: Pick<FamilyDetail, 'id' | 'children'>,
  locale: string,
): Promise<FamilyFeesData | null> {
  return settle('the fees of a family', async () => {
    const fees = withEnrollments(await getFamilyFees(access.session, family.id), family.children);
    const canManage = fees.canManage && !access.suspended;
    const [strips, choices] = await Promise.all([
      childStrips(access.session, fees),
      canManage ? staffChoices(access, fees, locale) : { months: [], plans: [] },
    ]);
    return { fees, strips, canManage, ...choices };
  });
}

// ------------------------------------------------------------------ services page

export async function loadServicesPage(search: Record<string, string | string[] | undefined>) {
  const access = await requireStudentsAccess();
  const { session } = access;
  const establishment =
    access.establishments.find((e) => e.id === search.establishment) ??
    access.establishments[0] ??
    null;
  const years = establishment ? await listYears(session, establishment.id) : [];
  const today = todayInTunis();
  const current = currentYear(years, today);
  const year = years.find((y) => y.id === search.year) ?? current;
  const base = { access, establishment, years };
  if (!establishment || !year) return { ...base, year: null, page: null };
  const path = { establishmentId: establishment.id, academicYearId: year.id };
  const closed = year.endDate < today;
  const [all, plan, overview] = await Promise.all([
    listServices(session, establishment.id),
    getFeePlan(session, path),
    getClassOverview(session, establishment.id, year.id),
  ]);
  // The subscriptions of an earlier year stay readable after the service was closed.
  const services = all.filter((s) => s.active || closed);
  const service = services.find((s) => s.id === search.service) ?? services[0] ?? null;
  return {
    ...base,
    year,
    page: {
      services,
      service,
      plan,
      levels: overview?.levels ?? [],
      months: monthsOf(year),
      isCurrentYear: year.id === current?.id,
      subscriptions: service ? await listSubscriptions(session, path, service.id) : [],
      canSubscribe: !closed && !access.suspended && subscribes(establishment),
      canManage: manages(establishment),
    },
  };
}

async function listSubscriptions(
  session: Session,
  path: { establishmentId: string; academicYearId: string },
  schoolServiceId: string,
): Promise<Subscription[]> {
  const { data, error, response } = await apiFor(session).GET(
    '/api/v1/establishments/{establishmentId}/academic-years/{academicYearId}/school-services/{schoolServiceId}/subscriptions',
    { params: { path: { ...path, schoolServiceId } }, cache: 'no-store' },
  );
  if (!data) throw apiError('GET …/subscriptions', response, error);
  return data.content;
}

// ------------------------------------------------------------------ "À vérifier" and home

async function listFeeReviews(
  session: Session,
  page: number,
  size: number,
): Promise<FeeReviewPage> {
  const { data, error, response } = await apiFor(session).GET('/api/v1/fee-reviews', {
    params: { query: { page, size } },
    cache: 'no-store',
  });
  if (!data) throw apiError('GET /api/v1/fee-reviews', response, error);
  return data;
}

const REVIEWS_PAGE_SIZE = 25;

/** The open items, with the months of their school year for the decisions that need one. */
export async function loadReviewsPage(page: number) {
  const access = await requireStudentsAccess();
  if (!access.isLead) return { access, reviews: null, months: {} };
  const reviews = await listFeeReviews(access.session, page, REVIEWS_PAGE_SIZE);
  const schools = [...new Set(reviews.content.map((r) => r.establishment.id))];
  const years = (await Promise.all(schools.map((id) => listYears(access.session, id)))).flat();
  return {
    access,
    reviews,
    months: Object.fromEntries(years.map((y) => [y.id, monthsOf(y)])) as Record<string, string[]>,
  };
}

/** Home cards of OWNER and DIRECTOR (AC-30). */
export async function getFeeTodo(access: StudentsAccess, locale: string): Promise<FeeTodo | null> {
  if (!access.isLead) return null;
  const { session } = access;
  const [drafts, reviews] = await Promise.all([
    settle('the fee plans to activate', async () => {
      const found = await Promise.all(
        access.establishments.filter(manages).map(async (e) => {
          const year = currentYear(await listYears(session, e.id), todayInTunis());
          if (!year) return null;
          const path = { establishmentId: e.id, academicYearId: year.id };
          const plan = await getFeePlan(session, path);
          if (plan?.status !== 'DRAFT' || plan.closed) return null;
          const overview = await getClassOverview(session, e.id, year.id);
          return {
            ...path,
            year: year.label,
            establishment: establishmentName(e, locale),
            students: (overview?.levels ?? []).reduce(
              (n, l) => n + l.withoutClassCount + l.classes.reduce((m, c) => m + c.studentCount, 0),
              0,
            ),
          };
        }),
      );
      return found.filter((d) => d !== null);
    }),
    settle(
      'the fees to verify',
      async () => (await listFeeReviews(session, 0, 1)).page.totalElements,
    ),
  ]);
  return { drafts: drafts ?? [], reviews: reviews ?? 0 };
}
