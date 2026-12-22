import { getTranslations } from 'next-intl/server';
import { StepHeader } from '@/features/setup/StepHeader';
import { getMe } from '@/features/me/data';
import { requireOwner } from '@/features/setup/data';
import { updateStudentNumbering } from '@/features/students/actions';
import { MatriculeSettingsForm } from '@/features/students/components/MatriculeSettingsForm';
import { getStudentNumbering } from '@/features/students/data';

/** Paramètres → Matricules (design §3.8, Q8): OWNER only; a DIRECTOR's direct URL gets 403. */
export default async function MatriculesSettingsPage() {
  const { session, tenantId } = await requireOwner();
  const [numbering, me, t] = await Promise.all([
    getStudentNumbering(session),
    getMe(),
    getTranslations('students'),
  ]);
  return (
    <>
      <StepHeader title={t('mat.title')} description={t('mat.intro')} />
      <MatriculeSettingsForm
        tenantId={tenantId}
        numbering={numbering}
        readOnly={me.activeTenant?.status === 'SUSPENDED'}
        action={updateStudentNumbering}
      />
    </>
  );
}
