import { CircleCheckIcon, CircleSlashIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';

/** Active / inactive with colour AND label (ADR-0012 §3: success / gray). */
export function ActiveBadge({ active }: { active: boolean }) {
  const t = useTranslations('setup');
  return active ? (
    <Badge color="success" size="sm" data-testid="badge-active">
      <CircleCheckIcon />
      {t('common.active')}
    </Badge>
  ) : (
    <Badge color="gray" size="sm" data-testid="badge-inactive">
      <CircleSlashIcon />
      {t('common.inactive')}
    </Badge>
  );
}
