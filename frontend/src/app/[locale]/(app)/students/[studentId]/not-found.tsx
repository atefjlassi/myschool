import { getTranslations } from 'next-intl/server';
import { StatusPage } from '@/components/status-page';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

/** "Élève introuvable" (design §3.4): same text for unknown, other establishment, other tenant. */
export default async function StudentNotFound() {
  const t = await getTranslations('students');
  return (
    <StatusPage
      testId="student-not-found"
      title={t('notFound.title')}
      description={t('notFound.body')}
    >
      <Link className={buttonVariants()} href="/students">
        {t('reg.backToList')}
      </Link>
    </StatusPage>
  );
}
