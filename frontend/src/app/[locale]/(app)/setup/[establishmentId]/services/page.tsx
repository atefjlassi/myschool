import { getLocale, getTranslations } from 'next-intl/server';
import { deleteService, saveServices, updateService } from '@/features/setup/actions';
import { nameOf } from '@/features/setup/catalog-label';
import { establishmentContext, listSchoolServices } from '@/features/setup/data';
import { SchoolServicesForm } from '@/features/setup/SchoolServicesForm';
import { StepHeader } from '@/features/setup/StepHeader';
import { previousHref } from '@/features/setup/steps';

/** Step 6: services the establishment sells (priced later in F-104). */
export default async function ServicesStepPage({
  params,
}: PageProps<'/[locale]/setup/[establishmentId]/services'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const [t, locale, services] = await Promise.all([
    getTranslations('setup'),
    getLocale(),
    listSchoolServices(establishmentId),
  ]);
  return (
    <>
      <StepHeader
        context={nameOf(ctx.establishment, locale)}
        title={t('steps.SERVICES')}
        description={t('services.description')}
      />
      <SchoolServicesForm
        tenantId={ctx.access.tenantId}
        mode="wizard"
        establishmentId={establishmentId}
        services={services}
        previousHref={previousHref(ctx.progress, { step: 'SERVICES', establishmentId })}
        actions={{ save: saveServices, update: updateService, remove: deleteService }}
      />
    </>
  );
}
