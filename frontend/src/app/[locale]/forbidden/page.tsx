import { getTranslations } from 'next-intl/server';
import { StatusPage } from '@/components/status-page';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

/** AC-19: a 403 from Spring lands here (translated, no user data, no shell). */
export default async function ForbiddenPage() {
  const t = await getTranslations('errors');
  return (
    <StatusPage
      testId="forbidden-page"
      title={t('forbidden.title')}
      description={t('forbidden.description')}
    >
      <Button asChild>
        <Link href="/">{t('home')}</Link>
      </Button>
    </StatusPage>
  );
}
