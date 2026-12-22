import { getTranslations } from 'next-intl/server';
import { saveServices } from '@/features/setup/actions';
import { establishmentContext, listSchoolServices } from '@/features/setup/data';
import { ServicesChecklist } from '@/features/setup/ServicesChecklist';
import { StepCard, WizardStepHeader } from '@/features/setup/StepHeader';
import { previousHref } from '@/features/setup/steps';

/** Step 6: services the establishment sells (priced later in F-104). */
export default async function ServicesStepPage({
  params,
}: PageProps<'/[locale]/setup/[establishmentId]/services'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const [t, services] = await Promise.all([
    getTranslations('setup'),
    listSchoolServices(establishmentId),
  ]);
  return (
    <>
      <WizardStepHeader
        progress={ctx.progress}
        step={{ step: 'SERVICES', establishmentId }}
        title={t('titles.SERVICES')}
        description={t('services.description')}
      />
      <StepCard>
        <ServicesChecklist
          tenantId={ctx.access.tenantId}
          establishmentId={establishmentId}
          services={services}
          previousHref={previousHref(ctx.progress, { step: 'SERVICES', establishmentId })}
          action={saveServices}
        />
      </StepCard>
    </>
  );
}
