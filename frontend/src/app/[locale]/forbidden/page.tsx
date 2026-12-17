import { getTranslations } from 'next-intl/server';
import { StatusPage } from '@/components/status-page';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

/** Forbidden codes with their own explanation on this page (F-004 AC-9). */
const EXPLAINED_CODES = ['organization.archived'] as const;

/** AC-19: a 403 from Spring lands here (translated, no user data, no shell). */
export default async function ForbiddenPage({ searchParams }: PageProps<'/[locale]/forbidden'>) {
  const { code } = await searchParams;
  const t = await getTranslations('errors');
  const explained = EXPLAINED_CODES.find((c) => c === code);
  return (
    <StatusPage
      testId="forbidden-page"
      title={t('forbidden.title')}
      description={explained ? t(`codes.${explained}`) : t('forbidden.description')}
    >
      <Link className={buttonVariants()} href="/">
        {t('home')}
      </Link>
    </StatusPage>
  );
}
