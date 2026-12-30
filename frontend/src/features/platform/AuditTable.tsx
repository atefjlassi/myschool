import { Hint } from '@/components/Hint';
import { useLocale, useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';
import { TableFrame } from '@/components/TableFrame';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDateTime } from '@/lib/dates';
import { AUDIT_ACTIONS, type AuditAction, type AuditEvent } from './types';

const OUTCOME_VARIANT = {
  ok: 'success',
  started: 'secondary',
  denied: 'destructive',
  error: 'warning',
} as const;

const shortId = (id: string) => id.slice(-12);

function isKnownAction(action: string): action is AuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(action);
}

/** AC-21: audit events, newest first (ids and codes only — there is no personal data in them). */
export function AuditTable({ events }: { events: AuditEvent[] }) {
  const t = useTranslations('platform.audit');
  const locale = useLocale();
  if (events.length === 0) {
    return <EmptyState testId="audit-empty" title={t('empty')} />;
  }
  return (
    <TableFrame>
      <Table data-testid="audit-table">
        <TableHeader>
          <TableRow>
            <TableHead>{t('columns.occurredAt')}</TableHead>
            <TableHead>{t('columns.action')}</TableHead>
            <TableHead>{t('columns.outcome')}</TableHead>
            <TableHead>{t('columns.organization')}</TableHead>
            <TableHead>{t('columns.actor')}</TableHead>
            <TableHead>{t('columns.target')}</TableHead>
            <TableHead>{t('columns.details')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.map((e) => (
            <TableRow key={e.id} data-testid="audit-row" data-action={e.action}>
              <TableCell className="whitespace-nowrap">
                {formatDateTime(e.occurredAt, locale)}
              </TableCell>
              <TableCell>
                {isKnownAction(e.action) ? t(`actions.${e.action}`) : e.action}
                <span className="block font-mono text-xs text-muted-foreground">{e.action}</span>
              </TableCell>
              <TableCell>
                <Badge variant={OUTCOME_VARIANT[e.outcome]} data-testid="audit-outcome">
                  {t(`outcomes.${e.outcome}`)}
                </Badge>
              </TableCell>
              <TableCell>
                {e.organizationName ?? (e.organizationId ? shortId(e.organizationId) : '—')}
              </TableCell>
              <TableCell>
                {t(`actorTypes.${e.actorType}`)}
                {e.actorUserId && (
                  <span className="block">
                    <Hint text={e.actorUserId} className="font-mono text-xs text-muted-foreground">
                      {shortId(e.actorUserId)}
                    </Hint>
                  </span>
                )}
                {e.platformScope && (
                  <span className="block text-xs text-muted-foreground">{t('platformScope')}</span>
                )}
              </TableCell>
              <TableCell>
                {e.targetType ?? '—'}
                {e.targetId && (
                  <span className="block">
                    <Hint text={e.targetId} className="font-mono text-xs text-muted-foreground">
                      {shortId(e.targetId)}
                    </Hint>
                  </span>
                )}
              </TableCell>
              <TableCell className="text-xs">
                {e.reason && <span className="block">{e.reason}</span>}
                {e.errorCode && (
                  <span className="block font-mono text-destructive">{e.errorCode}</span>
                )}
                {e.requestId && (
                  <span className="block">
                    <Hint text={t('requestId')} className="font-mono text-muted-foreground">
                      {e.requestId}
                    </Hint>
                  </span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableFrame>
  );
}
