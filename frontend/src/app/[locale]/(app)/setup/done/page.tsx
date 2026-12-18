import { getTranslations } from 'next-intl/server';
import { finishSetup } from '@/features/setup/actions';
import { getSetupProgress, requireSetupAccess } from '@/features/setup/data';
import { DoneChecklist } from '@/features/setup/DoneChecklist';
import { StepHeader } from '@/features/setup/StepHeader';

/** Step 7: checklist, next actions and (owner) "Terminer". */
export default async function DoneStepPage() {
  const access = await requireSetupAccess();
  const [progress, t] = await Promise.all([getSetupProgress(), getTranslations('setup')]);
  return (
    <>
      <StepHeader title={t('steps.DONE')} description={t('done.description')} />
      <DoneChecklist
        tenantId={access.tenantId}
        progress={progress}
        isOwner={access.isOwner}
        action={finishSetup}
      />
    </>
  );
}
