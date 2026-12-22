import { deleteService, saveServices, updateService } from '@/features/setup/actions';
import { establishmentContext, listSchoolServices } from '@/features/setup/data';
import { ServicesTable } from '@/features/setup/ServicesTable';

/** Settings → Services (AC-8/AC-9). */
export default async function ServicesSettingsPage({
  params,
}: PageProps<'/[locale]/settings/establishments/[establishmentId]/services'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const services = await listSchoolServices(establishmentId);
  return (
    <ServicesTable
      tenantId={ctx.access.tenantId}
      establishmentId={establishmentId}
      services={services}
      actions={{ save: saveServices, update: updateService, remove: deleteService }}
    />
  );
}
