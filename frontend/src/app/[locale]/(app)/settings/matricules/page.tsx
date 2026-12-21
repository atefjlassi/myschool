import { getMe } from '@/features/me/data';
import { requireOwner } from '@/features/setup/data';
import { updateStudentNumbering } from '@/features/students/actions';
import { MatriculeSettingsForm } from '@/features/students/components/MatriculeSettingsForm';
import { getStudentNumbering } from '@/features/students/data';

/** Paramètres → Matricules (design §3.8, Q8): OWNER only; a DIRECTOR's direct URL gets 403. */
export default async function MatriculesSettingsPage() {
  const { session, tenantId } = await requireOwner();
  const [numbering, me] = await Promise.all([getStudentNumbering(session), getMe()]);
  return (
    <MatriculeSettingsForm
      tenantId={tenantId}
      numbering={numbering}
      readOnly={me.activeTenant?.status === 'SUSPENDED'}
      action={updateStudentNumbering}
    />
  );
}
