import { getLocale, getTranslations } from 'next-intl/server';
import {
  completeStep,
  createEstablishments,
  deleteEstablishment,
  updateEstablishment,
} from '@/features/setup/actions';
import {
  getCatalog,
  getOrganizationProfile,
  getSetupProgress,
  listEstablishments,
  requireSetupAccess,
} from '@/features/setup/data';
import {
  type EstablishmentSummary,
  EstablishmentsManager,
} from '@/features/setup/EstablishmentsManager';
import { missingEstablishmentSteps } from '@/features/setup/steps';
import { getAcademicOverview } from '@/features/home/data';
import { listStudents } from '@/features/students/data';
import type { Session } from '@/lib/auth/session';
import { unstable_rethrow } from 'next/navigation';
import { StepHeader } from '@/features/setup/StepHeader';

/**
 * Settings → Établissements (AC-9/AC-10): the caller's establishments (a DIRECTOR sees only
 * theirs, read-only identity); the owner adds, edits and deletes.
 */
export default async function EstablishmentsSettingsPage() {
  const { session, tenantId, isOwner } = await requireSetupAccess();
  const locale = await getLocale();
  const [establishments, catalog, profile, progress, overview, t] = await Promise.all([
    listEstablishments(),
    getCatalog(),
    getOrganizationProfile(),
    getSetupProgress(),
    getAcademicOverview(session),
    getTranslations('setup'),
  ]);
  const summaries: Record<string, EstablishmentSummary> = Object.fromEntries(
    await Promise.all(
      establishments.map(async (e) => {
        const year = overview.establishments.find((o) => o.establishmentId === e.id);
        return [
          e.id,
          {
            yearLabel: year?.academicYearLabel ?? null,
            classes: year?.activeClassCount ?? 0,
            activeStudents: await activeStudents(session, e.id, locale),
            missing: missingEstablishmentSteps(progress, e.id),
          },
        ];
      }),
    ),
  );
  return (
    <>
      <StepHeader
        title={t('steps.ESTABLISHMENTS')}
        description={t('establishments.settingsDescription')}
      />
      <EstablishmentsManager
        tenantId={tenantId}
        view="list"
        summaries={summaries}
        establishments={establishments}
        cycles={catalog.cycles}
        organization={{ legalNameFr: profile.legalNameFr, legalNameAr: profile.legalNameAr }}
        canManage={isOwner}
        actions={{
          create: createEstablishments,
          update: updateEstablishment,
          remove: deleteEstablishment,
          complete: completeStep,
        }}
      />
    </>
  );
}

/** The card shows a dash when the count cannot be loaded; the page still works. */
async function activeStudents(
  session: Session,
  establishment: string,
  locale: string,
): Promise<number | null> {
  try {
    const page = await listStudents(session, { tab: 'ACTIVE', establishment, page: 0 }, locale, {
      size: 1,
    });
    return page.counts.active;
  } catch (e) {
    unstable_rethrow(e);
    console.error('Failed to count students', e instanceof Error ? e.message : e);
    return null;
  }
}
