import { notFound, unstable_rethrow } from 'next/navigation';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { cancelEnrollment, changeClass, enrollStudent } from '@/features/enrollment/actions';
import { EnrollmentsCard } from '@/features/enrollment/components/EnrollmentsCard';
import { listEnrollments } from '@/features/enrollment/data';
import type { EnrollmentList } from '@/features/enrollment/types';
import { StudentFeesView } from '@/features/fees/components/StudentFeesView';
import {
  cancelSubscription,
  correctInstallment,
  endDiscount,
  endSubscription,
  giveDiscount,
  setFirstMonth,
  subscribe,
} from '@/features/fees/student-actions';
import { loadStudentFees, runningFees } from '@/features/fees/student-data';
import {
  archiveStudent,
  changeStudentEstablishment,
  deleteStudent,
  moveStudent,
  restoreStudent,
  updateStudent,
} from '@/features/students/actions';
import { HistoryTable } from '@/features/students/components/HistoryTable';
import { pageHref } from '@/features/students/components/ListPager';
import { StudentDetailView } from '@/features/students/components/StudentDetailView';
import { getStudent, listStudentHistory, requireStudentsAccess } from '@/features/students/data';
import { displayName, establishmentName, familyLastName } from '@/features/students/names';
import type { HistoryEventPage, StudentDetail } from '@/features/students/types';
import { todayInTunis } from '@/lib/dates';

/**
 * Fiche élève (design §3.4): one `getStudent` per render, which writes `student.viewed` (AC-32).
 * Unknown, other-establishment and other-tenant ids all give the same 404 page (AC-28).
 * `?tab=history` shows the Historique when `VIEW_HISTORY` is allowed, `?tab=fees` the Frais (F-104;
 * `&enrollment=` for another school year), else the Fiche.
 */
export default async function StudentPage({
  params,
  searchParams,
}: PageProps<'/[locale]/students/[studentId]'>) {
  const { locale, studentId } = await params;
  setRequestLocale(locale);
  const access = await requireStudentsAccess();
  const student = await getStudent(studentId);
  if (!student) notFound();
  const sp = await searchParams;
  const uiLocale = await getLocale();
  const t = await getTranslations('students');
  const tab =
    sp.tab === 'history' && student.allowedActions.includes('VIEW_HISTORY')
      ? 'history'
      : sp.tab === 'fees'
        ? 'fees'
        : 'file';
  const page = Math.max(0, Number(sp.page ?? 0) || 0);

  let history: HistoryEventPage | null = null;
  if (tab === 'history') {
    try {
      history = await listStudentHistory(student.id, page);
    } catch (e) {
      unstable_rethrow(e);
    }
  }

  let enrollments: EnrollmentList | null = null;
  try {
    enrollments = await listEnrollments(access.session, student.id);
  } catch (e) {
    unstable_rethrow(e);
  }
  const name = displayName(student, uiLocale, 'natural').text;

  return (
    <StudentDetailView
      tenantId={access.tenantId}
      student={student}
      today={todayInTunis()}
      showEstablishment={access.establishments.length >= 2}
      otherEstablishments={access.ownedEstablishments
        .filter((e) => e.id !== student.establishment.id)
        .map((e) => ({ id: e.id, label: establishmentName(e, uiLocale) }))}
      done={doneMessage(String(sp.done ?? ''), student, t, uiLocale)}
      focusKey={
        ['archived', 'restored', 'moved', 'estChanged'].includes(String(sp.done))
          ? `${String(sp.done)}-${student.version}`
          : null
      }
      tab={tab}
      history={
        tab === 'history' ? (
          <HistoryTable
            data={history}
            hrefFor={(n) => pageHref(`/students/${student.id}`, { tab: 'history' }, n)}
          />
        ) : undefined
      }
      runningFees={runningFees(access, student, enrollments)}
      fees={
        tab === 'fees' ? (
          <StudentFeesView
            tenantId={access.tenantId}
            student={{ id: student.id, name, familyId: student.family.id }}
            data={await loadStudentFees(access, student, enrollments, sp.enrollment, uiLocale)}
            today={todayInTunis()}
            canPay={!access.suspended}
            actions={{
              subscribe,
              endSubscription,
              cancelSubscription,
              giveDiscount,
              endDiscount,
              correct: correctInstallment,
              setFirstMonth,
            }}
          />
        ) : undefined
      }
      enrollments={
        tab === 'file' ? (
          <EnrollmentsCard
            tenantId={access.tenantId}
            student={{ id: student.id, name }}
            establishmentId={student.establishment.id}
            today={todayInTunis()}
            enrollments={enrollments}
            actions={{ enroll: enrollStudent, change: changeClass, cancel: cancelEnrollment }}
          />
        ) : undefined
      }
      actions={{
        update: updateStudent,
        archive: archiveStudent,
        restore: restoreStudent,
        move: moveStudent,
        changeEstablishment: changeStudentEstablishment,
        remove: deleteStudent,
      }}
    />
  );
}

function doneMessage(
  done: string,
  student: StudentDetail,
  t: Awaited<ReturnType<typeof getTranslations<'students'>>>,
  locale: string,
): string | null {
  switch (done) {
    case 'registered':
      return t('detail.registered', { mat: `\u2066${student.matricule}\u2069` });
    case 'saved':
      return t('detail.saved');
    case 'archived':
      return t('detail.archived');
    case 'restored':
      return t('detail.restored');
    case 'moved': {
      const primary =
        student.family.guardians.find((g) => g.primary) ?? student.family.guardians[0];
      return t('detail.moved', {
        family: t('familyName', { name: familyLastName(primary, locale) }),
      });
    }
    case 'estChanged':
      return t('detail.estChanged');
    case 'enrolled':
      return t('detail.enrolled');
    case 'classChanged':
      return t('detail.classChanged');
    case 'enrollmentCancelled':
      return t('detail.enrollmentCancelled');
    default:
      return null;
  }
}
