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
    <>
      <EstablishmentsManager
        tenantId={ctx.access.tenantId}
        mode="settings"
        establishments={[ctx.establishment]}
        cycles={catalog.cycles}
        organization={{ legalNameFr: profile.legalNameFr, legalNameAr: profile.legalNameAr }}
        canManage={ctx.access.isOwner}
        allowCreate={false}
        actions={{
          create: createEstablishments,
          update: updateEstablishment,
          remove: deleteEstablishment,
          complete: completeStep,
        }}
      />
      <section className="flex flex-col gap-2" data-testid="establishment-checklist">
        <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">
          {t('done.checklist')}
        </h3>
        <ul className="flex flex-col gap-1">
          {ESTABLISHMENT_STEPS.map((step) => {
            const done = completedAt(ctx.progress, { step, establishmentId }) !== null;
            return (
              <li key={step}>
                <Link
                  href={settingsHref(establishmentId, step)}
                  data-state={done ? 'completed' : 'missing'}
                  data-testid={`checklist-${step}`}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-gray-100 dark:hover:bg-white/5"
                >
                  {done ? (
                    <CheckIcon className="size-4 text-green-500" />
                  ) : (
                    <CircleIcon className="size-4 text-amber-500" />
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
      </section>
    </>
  );
}
