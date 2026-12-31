import {
  addAccess,
  cancelInvitation,
  changeAccess,
  inviteStaff,
  resendInvitation,
  stopStaff,
} from '@/features/staff/actions';
import { StaffView } from '@/features/staff/components/StaffView';
import { requireStaffAccess } from '@/features/staff/data';
import { teacherClassNames } from '@/features/teaching/actions';

/** Paramètres → Personnel (F-107): the people a user may see, and the pending invitations. */
export default async function StaffPage({ params }: PageProps<'/[locale]/settings/staff'>) {
  const { locale } = await params;
  const { tenantId, staff, scope } = await requireStaffAccess(locale);
  return (
    <StaffView
      tenantId={tenantId}
      staff={staff}
      scope={scope}
      actions={{
        invite: inviteStaff,
        resend: resendInvitation,
        cancel: cancelInvitation,
        add: addAccess,
        change: changeAccess,
        stop: stopStaff,
        classesOf: teacherClassNames,
      }}
    />
  );
}
