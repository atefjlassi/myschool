import { notFound } from 'next/navigation';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { PageHeader } from '@/components/PageHeader';
import { PageTitle } from '@/components/PageTitle';
import { Note } from '@/features/fees/components/FeePlanView';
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
import { loadFormerFees } from '@/features/fees/student-data';
import { displayName, establishmentName } from '@/features/students/names';
import { redirect } from '@/i18n/navigation';
import { todayInTunis } from '@/lib/dates';

/**
 * Fees of a student in one school and year, from Services, "À vérifier" and the family page (F-104
 * AC-35). A student the user still reads: their own page, tab Frais. One who moved to another
 * school: their fees here, with the name and the matricule only; the family can still pay (F-105
 * AC-2).
 */
export default async function StudentFeesPage({
  params,
}: PageProps<'/[locale]/student-fees/[establishmentId]/[academicYearId]/[studentId]'>) {
  const { locale, establishmentId, academicYearId, studentId } = await params;
  setRequestLocale(locale);
  const uiLocale = await getLocale();
  const found = await loadFormerFees({ establishmentId, academicYearId, studentId });
  if (!found) notFound();
  if (!found.view) {
    const enrollment = found.enrollmentId ? `&enrollment=${found.enrollmentId}` : '';
    return redirect({ href: `/students/${studentId}?tab=fees${enrollment}`, locale: uiLocale });
  }
  const { access, data } = found.view;
  const { student, establishment, familyId } = data.view!.fees;
  const name = displayName(student, uiLocale, 'natural').text;
  const t = await getTranslations('fees');
  const nav = await getTranslations('nav');
  const title = t('former.title', { name });
  return (
    <div className="flex flex-col gap-6" data-testid="former-fees">
      <PageBreadcrumb parents={[{ href: '/students', label: nav('students') }]} current={title} />
      <PageHeader className="flex-col items-start gap-3">
        <PageTitle testId="former-title">{title}</PageTitle>
        <p className="flex flex-wrap gap-x-5 text-muted-foreground">
          <bdi dir="ltr">{student.matricule}</bdi>
          <span>{establishmentName(establishment, uiLocale)}</span>
        </p>
      </PageHeader>
      <Note testId="former-note">{t('former.note')}</Note>
      <StudentFeesView
        tenantId={access.tenantId}
        student={{ id: student.id, name, familyId: familyId ?? '' }}
        data={data}
        today={todayInTunis()}
        canPay={!access.suspended && !!familyId}
        former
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
    </div>
  );
}
