import { getTranslations } from 'next-intl/server';
import { StatusPage } from '@/components/status-page';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

/** "Famille introuvable" (design §3.7): unknown, out of scope or another tenant. */
export default async function FamilyNotFound() {
  const t = await getTranslations('students');
  return (
    <StatusPage
      testId="family-not-found"
      title={t('notFound.familyTitle')}
      description={t('notFound.body')}
    >
      <Link className={buttonVariants()} href="/families">
        {t('notFound.familyBack')}
      </Link>
    </StatusPage>
  );
}
