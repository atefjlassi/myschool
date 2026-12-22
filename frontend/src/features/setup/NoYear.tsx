import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { settingsHref } from './steps';

/** Levels and classes of an establishment that has no school year yet. */
export function NoYear({ establishmentId }: { establishmentId: string }) {
  const t = useTranslations('settings');
  return (
    <div className="flex flex-col items-start gap-3" data-testid="settings-no-year">
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('noYear')}</p>
      <Link
        href={`${settingsHref(establishmentId, 'ACADEMIC_YEAR')}?year=new`}
        className={buttonVariants({ variant: 'outline' })}
      >
        {t('newYear')}
      </Link>
    </div>
  );
}
