import { useTranslations } from 'next-intl';

export default function Loading() {
  const t = useTranslations('common');
  return (
    <p role="status" className="p-4 text-muted-foreground">
      {t('loading')}
    </p>
  );
}
