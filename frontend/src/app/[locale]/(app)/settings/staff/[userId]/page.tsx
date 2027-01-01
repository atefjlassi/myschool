import { notFound, unstable_rethrow } from 'next/navigation';
import { addAccess, changeAccess, removeAccess, stopStaff } from '@/features/staff/actions';
import { StaffHistory } from '@/features/staff/components/StaffHistory';
import { StaffMemberView } from '@/features/staff/components/StaffMemberView';
import { getStaffMember, listStaffHistory, requireStaffAccess } from '@/features/staff/data';
import type { StaffHistoryPage } from '@/features/staff/types';
import {
  addTeacherClasses,
  classSubjects,
  removeTeacherClass,
  setTeacherSubjects,
  teacherClassNames,
} from '@/features/teaching/actions';
import { TeacherClassesCard } from '@/features/teaching/components/TeacherClassesCard';
import { loadTeacherSchools } from '@/features/teaching/data';

/**
 * One person of the staff (F-107). Unknown, of another organization and out of sight give the same 404 page. The
 * Historique is for owners.
 */
export default async function StaffMemberPage({
  params,
  searchParams,
}: PageProps<'/[locale]/settings/staff/[userId]'>) {
  const { locale, userId } = await params;
  const { session, tenantId, scope } = await requireStaffAccess(locale);
  const member = await getStaffMember(session, userId);
  if (!member) notFound();
  const page = Math.max(0, Math.trunc(Number((await searchParams).page ?? 0)) || 0);

  async function loadHistory(id: string): Promise<StaffHistoryPage | null> {
    if (!scope.isOwner) return null;
    try {
      return await listStaffHistory(session, id, page);
    } catch (e) {
      unstable_rethrow(e);
      console.error('Failed to load staff history', e instanceof Error ? e.name : 'error');
      return null;
    }
  }
  const [history, schools] = await Promise.all([
    loadHistory(member.userId),
    loadTeacherSchools(session, member, locale),
  ]);

  return (
    <StaffMemberView
      tenantId={tenantId}
      member={member}
      scope={scope}
      actions={{
        add: addAccess,
        change: changeAccess,
        remove: removeAccess,
        stop: stopStaff,
        classesOf: teacherClassNames,
      }}
      classes={
        schools.length > 0 && (
          <TeacherClassesCard
            tenantId={tenantId}
            member={member}
            schools={schools}
            showSchools={scope.severalSchools}
            readOnly={scope.readOnly}
            actions={{
              add: addTeacherClasses,
              remove: removeTeacherClass,
              subjectsOf: classSubjects,
              setSubjects: setTeacherSubjects,
            }}
          />
        )
      }
      history={
        scope.isOwner && (
          <StaffHistory data={history} userId={member.userId} showPlaces={scope.severalSchools} />
        )
      }
    />
  );
}
