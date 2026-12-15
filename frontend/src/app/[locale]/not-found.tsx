import { getTranslations } from 'next-intl/server';
import { StatusPage } from '@/components/status-page';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export default async function NotFound() {
  const t = await getTranslations('errors');
  return (
    <StatusPage
      testId="not-found-page"
      title={t('notFound.title')}
      description={t('notFound.description')}
    >
      <Button asChild>
        <Link href="/">{t('home')}</Link>
      </Button>
    </StatusPage>
  );
}
