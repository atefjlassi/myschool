import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import type { InvitationStatus, OrganizationStatus } from './types';

const ORGANIZATION_VARIANT = {
  TRIAL: 'secondary',
  ACTIVE: 'success',
  SUSPENDED: 'warning',
  ARCHIVED: 'muted',
} as const;

const INVITATION_VARIANT = {
  PENDING: 'secondary',
  EXPIRED: 'warning',
  ACCEPTED: 'success',
  REVOKED: 'muted',
} as const;

export function StatusBadge({ status }: { status: OrganizationStatus }) {
  const t = useTranslations('platform.status');
  return (
    <Badge variant={ORGANIZATION_VARIANT[status]} data-testid="organization-status">
      {t(status)}
    </Badge>
  );
}

export function InvitationStatusBadge({ status }: { status: InvitationStatus }) {
  const t = useTranslations('platform.invitations.status');
  return (
    <Badge variant={INVITATION_VARIANT[status]} data-testid="invitation-status">
      {t(status)}
    </Badge>
  );
}
