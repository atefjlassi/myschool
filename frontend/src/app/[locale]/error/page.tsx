import { getTranslations } from 'next-intl/server';
import { StatusPage } from '@/components/status-page';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { toErrorCode } from '@/lib/api/problem';

/** Error landing page for BFF redirects (`?code=auth.providerUnavailable`, login failures…). */
export default async function ErrorPage({ searchParams }: PageProps<'/[locale]/error'>) {
  const { code } = await searchParams;
  const errorCode = toErrorCode(Array.isArray(code) ? code[0] : code);
  const t = await getTranslations('errors');
  return (
    <StatusPage
      testId="error-page"
      title={t('generic.title')}
      description={t(`codes.${errorCode}` as 'codes.unknown')}
    >
      {/* A full navigation on purpose: /auth/login is a route handler, not a page. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a className={buttonVariants()} href="/auth/login">
        {t('login')}
      </a>

      <Link className={buttonVariants({ variant: 'outline' })} href="/">
        {t('home')}
      </Link>
    </StatusPage>
  );
}
