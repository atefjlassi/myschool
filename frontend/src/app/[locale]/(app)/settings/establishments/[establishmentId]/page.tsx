import { Section, SectionColumns } from '@/components/Section';
import { CheckIcon, CircleIcon } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import {
  completeStep,
  createEstablishments,
  deleteEstablishment,
  updateEstablishment,
} from '@/features/setup/actions';
import { establishmentContext, getCatalog, getOrganizationProfile } from '@/features/setup/data';
import { EstablishmentsManager } from '@/features/setup/EstablishmentsManager';
import { ESTABLISHMENT_STEPS, completedAt, settingsHref } from '@/features/setup/steps';
import { Link } from '@/i18n/navigation';

/**
 * Establishment overview: identity (owner edits it) and the setup checklist from
 * `GET /setup-progress`, so an establishment added after `DONE` is completed here (design §5).
 */
export default async function EstablishmentOverviewPage({
  params,
}: PageProps<'/[locale]/settings/establishments/[establishmentId]'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const [catalog, profile, t] = await Promise.all([
    getCatalog(),
    getOrganizationProfile(),
    getTranslations('setup'),
  ]);
  return (
    <SectionColumns>
      <EstablishmentsManager
        tenantId={ctx.access.tenantId}
        view="detail"
        establishments={[ctx.establishment]}
        cycles={catalog.cycles}
        organization={{ legalNameFr: profile.legalNameFr, legalNameAr: profile.legalNameAr }}
        canManage={ctx.access.isOwner}
        actions={{
          create: createEstablishments,
          update: updateEstablishment,
          remove: deleteEstablishment,
          complete: completeStep,
        }}
      />
      <Section title={t('done.checklist')} testId="establishment-checklist">
        <ul className="flex flex-col divide-y">
          {ESTABLISHMENT_STEPS.map((step) => {
            const done = completedAt(ctx.progress, { step, establishmentId }) !== null;
            return (
              <li key={step}>
                <Link
                  href={settingsHref(establishmentId, step)}
                  data-state={done ? 'completed' : 'missing'}
                  data-testid={`checklist-${step}`}
                  className="flex min-h-11 items-center gap-2 rounded-md outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {done ? (
                    <CheckIcon className="size-4 text-success" />
                  ) : (
                    <CircleIcon className="size-4 text-warning" />
                  )}
                  {t(`steps.${step}`)}
                  <span className="sr-only">
                    ({done ? t('stepper.completed') : t('done.todo')})
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Section>
    </SectionColumns>
  );
}
