import { notFound, redirect, unstable_rethrow } from 'next/navigation';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { StatusPage } from '@/components/status-page';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { addStudentToFamily, registerFamily } from '@/features/students/actions';
import {
  RegistrationForm,
  type SiblingFamily,
} from '@/features/students/components/RegistrationForm';
import {
  getFamily,
  getStudentNumbering,
  isUuid,
  requireStudentsAccess,
} from '@/features/students/data';
import { establishmentName } from '@/features/students/names';

/**
 * Nouvelle inscription (design §3.3): SECRETARY, DIRECTOR, OWNER. ACCOUNTANT → 403 page; a
 * suspended organization shows the read-only message. `?familyId=` opens sibling mode for a
 * family the caller sees (AC-11; reading it writes `family.viewed`, which is true).
 */
export default async function NewStudentPage({
  params,
  searchParams,
}: PageProps<'/[locale]/students/new'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const access = await requireStudentsAccess();
  const t = await getTranslations('students');
  if (access.suspended) {
    return (
      <StatusPage
        testId="registration-suspended"
        title={t('reg.title')}
        description={t('reg.suspended')}
      >
        <Link href="/students" className={buttonVariants({ variant: 'outline' })}>
          {t('reg.backToList')}
        </Link>
      </StatusPage>
    );
  }
  if (!access.canWrite) redirect(`/${locale}/forbidden`);

  const sp = await searchParams;
  const familyId = Array.isArray(sp.familyId) ? sp.familyId[0] : sp.familyId;
  let sibling: SiblingFamily | null = null;
  if (familyId !== undefined) {
    const family = isUuid(familyId) ? await getFamily(familyId) : null;
    if (!family) notFound();
    sibling = { id: family.id, guardians: family.guardians, children: family.children };
  }

  let nextMatricule: string | null = null;
  if (access.isLead) {
    try {
      nextMatricule = (await getStudentNumbering(access.session)).nextMatricule;
    } catch (e) {
      unstable_rethrow(e);
    }
  }
  const uiLocale = await getLocale();
  return (
    <RegistrationForm
      key={sibling?.id ?? 'new'}
      tenantId={access.tenantId}
      establishments={access.writableEstablishments.map((e) => ({
        id: e.id,
        label: establishmentName(e, uiLocale),
      }))}
      canSetMatricule={access.isLead}
      nextMatricule={nextMatricule}
      initialSibling={sibling}
      actions={{ register: registerFamily, addToFamily: addStudentToFamily }}
    />
  );
}
