import { useLocale, useTranslations } from 'next-intl';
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
import type { HistoryEventPage } from '../types';
import { ListPager } from './ListPager';
import { Notice } from '@/components/Notice';
import { EmptyState } from '@/components/EmptyState';
import { TableFrame } from '@/components/TableFrame';

/**
 * Historique (design §3.6, AC-33): who opened or changed the file, newest first. Actor: current
 * display name and roles, or "Ancien membre du personnel"; `denied` outcomes carry "Refusé".
 */
export function HistoryTable({
  data,
  hrefFor,
}: {
  data: HistoryEventPage | null;
  hrefFor: (page: number) => string;
}) {
  const t = useTranslations('students');
  const tRoles = useTranslations('roles');
  const locale = useLocale();
  return (
    <div className="flex flex-col gap-4" data-testid="history">
      <p className="text-sm text-muted-foreground">{t('history.intro')}</p>
      {data === null ? (
        <Notice tone="destructive" role="alert" testId="history-error">
          {t('history.loadError')}
        </Notice>
      ) : data.content.length === 0 ? (
        <EmptyState testId="history-empty" className="border" title={t('history.empty')} />
      ) : (
        <>
          <TableFrame>
            <Table data-testid="history-table">
              <TableHeader>
                <TableRow>
                  <TableHead>{t('history.colWhen')}</TableHead>
                  <TableHead>{t('history.colWho')}</TableHead>
                  <TableHead>{t('history.colWhat')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.content.map((e, i) => {
                  const [scope, verb] = e.action.split('.');
                  const label = t.has(`audit.${scope}.${verb}` as 'audit.student.viewed')
                    ? t(`audit.${scope}.${verb}` as 'audit.student.viewed')
                    : t('history.unknownAction');
                  return (
                    <TableRow key={`${e.occurredAt}-${i}`} data-testid="history-row">
                      <TableCell className="align-top whitespace-nowrap tabular-nums">
                        <bdi>{formatDateTime(e.occurredAt, locale)}</bdi>
                      </TableCell>
                      <TableCell className="align-top">
                        {e.actor.former || !e.actor.displayName ? (
                          <span data-testid="history-former">{t('history.former')}</span>
                        ) : (
                          <span className="flex flex-col">
                            <span>{e.actor.displayName}</span>
                            <span className="meta-line">
                              {e.actor.roles.map((r) => tRoles(r)).join(', ')}
                            </span>
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="align-top">
                        <span className="flex flex-wrap items-center gap-2">
                          {label}
                          {e.outcome === 'denied' && (
                            <Badge variant="destructive" data-testid="history-denied">
                              {t('history.denied')}
                            </Badge>
                          )}
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableFrame>
          <ListPager page={data.page} hrefFor={hrefFor} />
        </>
      )}
    </div>
  );
}
