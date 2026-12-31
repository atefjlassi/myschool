import { notFound, unstable_rethrow } from 'next/navigation';
import { addAccess, changeAccess, removeAccess, stopStaff } from '@/features/staff/actions';
import { StaffHistory } from '@/features/staff/components/StaffHistory';
import { StaffMemberView } from '@/features/staff/components/StaffMemberView';
import { getStaffMember, listStaffHistory, requireStaffAccess } from '@/features/staff/data';
import type { StaffHistoryPage } from '@/features/staff/types';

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

  let history: StaffHistoryPage | null = null;
  if (scope.isOwner) {
    try {
      history = await listStaffHistory(session, member.userId, page);
    } catch (e) {
      unstable_rethrow(e);
      console.error('Failed to load staff history', e instanceof Error ? e.name : 'error');
    }
  }

  return (
    <StaffMemberView
      tenantId={tenantId}
      member={member}
      scope={scope}
      actions={{ add: addAccess, change: changeAccess, remove: removeAccess, stop: stopStaff }}
      history={
        scope.isOwner && (
          <StaffHistory data={history} userId={member.userId} showPlaces={scope.severalSchools} />
        )
      }
    />
  );
}
