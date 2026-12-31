import { getTranslations } from 'next-intl/server';
import { StatusPage } from '@/components/status-page';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

/** Same text for an unknown person, one of another organization and one out of sight (F-107 AC-4). */
export default async function StaffMemberNotFound() {
  const t = await getTranslations('staff.member');
  return (
    <StatusPage testId="staff-not-found" title={t('notFoundTitle')} description={t('notFoundText')}>
      <Link className={buttonVariants()} href="/settings/staff">
        {t('back')}
      </Link>
    </StatusPage>
  );
}
