import { CalendarIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { settingsHref } from './steps';

/** Levels and classes of an establishment that has no school year yet. */
export function NoYear({ establishmentId }: { establishmentId: string }) {
  const t = useTranslations('settings');
  return (
    <EmptyState
      testId="settings-no-year"
      icon={CalendarIcon}
      title={t('noYear')}
      action={
        <Link
          href={`${settingsHref(establishmentId, 'ACADEMIC_YEAR')}?year=new`}
          className={buttonVariants({ variant: 'outline' })}
        >
          {t('newYear')}
        </Link>
      }
    />
  );
}
