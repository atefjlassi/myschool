import { getTranslations } from 'next-intl/server';
import { StatusPage } from '@/components/status-page';
import { buttonVariants } from '@/components/ui/button';
import { fetchMe } from '@/features/me/data';
import { AccessStopped } from '@/features/shell/AccessStopped';
import { Link } from '@/i18n/navigation';
import { getSession } from '@/lib/auth/get-session';

/** Forbidden codes with their own explanation on this page (F-004 AC-9). */
const EXPLAINED_CODES = ['organization.archived'] as const;

/**
 * F-107 AC-23: the first refused request of somebody whose access was just stopped lands here. The page is also
 * for visitors without a session, and must show even when the API does not answer.
 */
async function isAccessStopped(): Promise<boolean> {
  const session = await getSession();
  if (!session) return false;
  try {
    return (await fetchMe(session)).accessStopped;
  } catch {
    // Also the redirect of a refused `/me`: it comes back to this page, without end.
    return false;
  }
}

/** AC-19: a 403 from Spring lands here (translated, no user data, no shell). */
export default async function ForbiddenPage({ searchParams }: PageProps<'/[locale]/forbidden'>) {
  const { code } = await searchParams;
  if (await isAccessStopped()) return <AccessStopped />;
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
