import { getLocale } from 'next-intl/server';
import { nameOf } from '@/features/setup/catalog-label';
import { establishmentContext } from '@/features/setup/data';
import { EstablishmentTabs } from '@/features/setup/EstablishmentTabs';
import { StepBody } from '@/features/setup/StepHeader';

/** One establishment's Settings (AC-9): overview, year, levels, classes, services. */
export default async function EstablishmentSettingsLayout({
  children,
  params,
}: LayoutProps<'/[locale]/settings/establishments/[establishmentId]'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const locale = await getLocale();
  const { nameFr, nameAr } = ctx.establishment;
  const otherName = nameAr
    ? locale === 'ar'
      ? { text: nameFr, lang: 'fr' }
      : { text: nameAr, lang: 'ar' }
    : null;
  return (
    <>
      <EstablishmentTabs
        establishmentId={establishmentId}
        name={nameOf(ctx.establishment, locale)}
        otherName={otherName}
        years={ctx.years.map(({ id, label }) => ({ id, label }))}
        currentYearId={ctx.year?.id ?? null}
      />
      <StepBody>{children}</StepBody>
    </>
  );
}
