import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import type { InvitationStatus, OrganizationStatus } from './types';

const ORGANIZATION_COLOR = {
  TRIAL: 'info',
  ACTIVE: 'success',
  SUSPENDED: 'warning',
  ARCHIVED: 'gray',
} as const;

const INVITATION_COLOR = {
  PENDING: 'info',
  EXPIRED: 'warning',
  ACCEPTED: 'success',
  REVOKED: 'gray',
} as const;

export function StatusBadge({ status }: { status: OrganizationStatus }) {
  const t = useTranslations('platform.status');
  return (
    <Badge color={ORGANIZATION_COLOR[status]} data-testid="organization-status">
      {t(status)}
    </Badge>
  );
}

export function InvitationStatusBadge({ status }: { status: InvitationStatus }) {
  const t = useTranslations('platform.invitations.status');
  return (
    <Badge color={INVITATION_COLOR[status]} data-testid="invitation-status">
      {t(status)}
    </Badge>
  );
}
