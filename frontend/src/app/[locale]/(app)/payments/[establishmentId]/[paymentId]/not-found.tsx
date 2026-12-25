import { getTranslations } from 'next-intl/server';
import { StatusPage } from '@/components/status-page';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

/** Unknown payment, or one of another establishment or organization (AC-57, AC-58). */
export default async function PaymentNotFound() {
  const t = await getTranslations('payments');
  return (
    <StatusPage
      testId="payment-not-found"
      title={t('detail.notFoundTitle')}
      description={t('detail.notFound')}
    >
      <Link className={buttonVariants()} href="/payments">
        {t('detail.notFoundBack')}
      </Link>
    </StatusPage>
  );
}
