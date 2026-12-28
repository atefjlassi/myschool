import { CircleCheckIcon, CircleSlashIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';

/** Active / inactive with colour AND label. */
export function ActiveBadge({ active }: { active: boolean }) {
  const t = useTranslations('setup');
  return active ? (
    <Badge variant="success" data-testid="badge-active">
      <CircleCheckIcon data-icon="inline-start" />
      {t('common.active')}
    </Badge>
  ) : (
    <Badge variant="secondary" data-testid="badge-inactive">
      <CircleSlashIcon data-icon="inline-start" />
      {t('common.inactive')}
    </Badge>
  );
}
