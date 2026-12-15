import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { formatDateTime } from '@/lib/dates';
import { AUDIT_ACTIONS, type AuditAction, type AuditEvent } from './types';

const OUTCOME_VARIANT = {
  ok: 'success',
  started: 'secondary',
  denied: 'danger',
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
    return (
      <p data-testid="audit-empty" className="rounded-lg border bg-card p-4">
        {t('empty')}
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table data-testid="audit-table" className="w-full text-sm">
        <thead className="bg-muted/50">
          <tr>
            <th className="px-3 py-2 text-start font-medium">{t('columns.occurredAt')}</th>
            <th className="px-3 py-2 text-start font-medium">{t('columns.action')}</th>
            <th className="px-3 py-2 text-start font-medium">{t('columns.outcome')}</th>
            <th className="px-3 py-2 text-start font-medium">{t('columns.organization')}</th>
            <th className="px-3 py-2 text-start font-medium">{t('columns.actor')}</th>
            <th className="px-3 py-2 text-start font-medium">{t('columns.target')}</th>
            <th className="px-3 py-2 text-start font-medium">{t('columns.details')}</th>
          </tr>
        </thead>
        <tbody>
          {events.map((e) => (
            <tr key={e.id} data-testid="audit-row" data-action={e.action} className="border-t">
              <td className="px-3 py-2 whitespace-nowrap">
                {formatDateTime(e.occurredAt, locale)}
              </td>
              <td className="px-3 py-2">
                {isKnownAction(e.action) ? t(`actions.${e.action}`) : e.action}
                <span className="block font-mono text-xs text-muted-foreground">{e.action}</span>
              </td>
              <td className="px-3 py-2">
                <Badge variant={OUTCOME_VARIANT[e.outcome]} data-testid="audit-outcome">
                  {t(`outcomes.${e.outcome}`)}
                </Badge>
              </td>
              <td className="px-3 py-2">
                {e.organizationName ?? (e.organizationId ? shortId(e.organizationId) : '—')}
              </td>
              <td className="px-3 py-2">
                {t(`actorTypes.${e.actorType}`)}
                {e.actorUserId && (
                  <span
                    className="block font-mono text-xs text-muted-foreground"
                    title={e.actorUserId}
                  >
                    {shortId(e.actorUserId)}
                  </span>
                )}
                {e.platformScope && (
                  <span className="block text-xs text-muted-foreground">{t('platformScope')}</span>
                )}
              </td>
              <td className="px-3 py-2">
                {e.targetType ?? '—'}
                {e.targetId && (
                  <span
                    className="block font-mono text-xs text-muted-foreground"
                    title={e.targetId}
                  >
                    {shortId(e.targetId)}
                  </span>
                )}
              </td>
              <td className="px-3 py-2 text-xs">
                {e.reason && <span className="block">{e.reason}</span>}
                {e.errorCode && (
                  <span className="block font-mono text-destructive">{e.errorCode}</span>
                )}
                {e.requestId && (
                  <span className="block font-mono text-muted-foreground" title={t('requestId')}>
                    {e.requestId}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
