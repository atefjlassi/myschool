import { getLocale } from 'next-intl/server';
import { nameOf } from '@/features/setup/catalog-label';
import { establishmentContext } from '@/features/setup/data';
import { EstablishmentTabs } from '@/features/setup/EstablishmentTabs';
import { StepCard } from '@/features/setup/StepHeader';

/** One establishment's Settings (AC-9): overview, year, levels, classes, services. */
export default async function EstablishmentSettingsLayout({
  children,
  params,
}: LayoutProps<'/[locale]/settings/establishments/[establishmentId]'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  return (
    <>
      <EstablishmentTabs
        establishmentId={establishmentId}
        name={nameOf(ctx.establishment, await getLocale())}
        years={ctx.years.map(({ id, label }) => ({ id, label }))}
        currentYearId={ctx.year?.id ?? null}
      />
      <StepCard>{children}</StepCard>
    </>
  );
}
