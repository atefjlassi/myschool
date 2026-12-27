'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Card } from '@/features/students/components/bits';
import { ConfirmDialog } from '@/features/students/components/ConfirmDialog';
import { useStudentAction } from '@/features/students/use-student-action';
import { Link } from '@/i18n/navigation';
import { formatDateTime } from '@/lib/dates';
import type { undoImport } from './actions';
import type { StudentImport } from './types';

/** What was saved, and what to do next (F-109 AC-11). */
export function ImportReport({
  item,
  establishmentId,
}: {
  item: StudentImport;
  establishmentId: string;
}) {
  const t = useTranslations('import');
  const figures = [
    ['students', item.studentCount],
    ['newFamilies', item.newFamilyCount],
    ['joinedFamilies', item.joinedFamilyCount],
    ['noPhone', item.withoutPhoneCount],
  ] as const;
  return (
    <div className="flex flex-col gap-5" data-testid="import-report">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {figures.map(([key, value]) => (
          <div
            key={key}
            className="flex flex-col-reverse justify-end rounded-2xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-800 dark:bg-white/3"
          >
            <dt className="text-sm text-gray-600 dark:text-gray-400">{t(`report.${key}`)}</dt>
            <dd
              className="text-2xl font-semibold text-gray-800 tabular-nums dark:text-white/90"
              data-testid={`report-${key}`}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {!item.undoneAt && (
        <Card title={t('report.next')}>
          {(
            [
              ['classes', `/classes?establishment=${establishmentId}`, 'default'],
              ['files', '/students?status=INCOMPLETE', 'outline'],
            ] as const
          ).map(([key, href, variant]) => (
            <div key={key} className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="min-w-0 flex-1 basis-60">
                <p className="font-medium text-gray-800 dark:text-white/90">
                  {t(`report.${key}Title`)}
                </p>
                <p className="text-gray-600 dark:text-gray-400">{t(`report.${key}Body`)}</p>
              </div>
              <Link
                href={href}
                className={buttonVariants({ variant, className: 'h-11' })}
                data-testid={`report-${key}`}
              >
                {t(`report.${key}Open`)}
              </Link>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

/** Earlier imports of the establishment, with "Annuler l'import" while it is possible (AC-12). */
export function ImportHistory({
  tenantId,
  establishmentId,
  items,
  undo,
}: {
  tenantId: string;
  establishmentId: string;
  items: StudentImport[];
  undo: typeof undoImport;
}) {
  const t = useTranslations('import');
  const action = useStudentAction();
  const [target, setTarget] = useState<StudentImport | null>(null);
  if (items.length === 0) return null;
  return (
    <Card title={t('history.title')} testId="import-history">
      {/* Phones: the date wraps and cells are tighter, so that "Annuler l'import" is never cut off. */}
      <Table className="max-sm:[&_td]:px-2 max-sm:[&_th]:px-2">
        <TableHeader>
          <TableRow>
            <TableHead>{t('history.date')}</TableHead>
            <TableHead className="hidden sm:table-cell">{t('history.file')}</TableHead>
            <TableHead className="hidden md:table-cell">{t('history.by')}</TableHead>
            <TableHead>{t('history.students')}</TableHead>
            <TableHead>
              <span className="sr-only">{t('history.undo')}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.id} data-testid="import-history-row">
              <TableCell className="tabular-nums sm:whitespace-nowrap">
                <bdi dir="ltr">{formatDateTime(item.createdAt, 'fr')}</bdi>
              </TableCell>
              <TableCell className="hidden break-all sm:table-cell">
                <bdi>{item.fileName}</bdi>
              </TableCell>
              <TableCell className="hidden md:table-cell">
                {item.createdBy ?? t('history.former')}
              </TableCell>
              <TableCell className="tabular-nums">{item.studentCount}</TableCell>
              <TableCell className="text-end">
                {item.undoneAt ? (
                  <Badge color="light" size="sm" data-testid="import-undone">
                    {t('history.undone')}
                  </Badge>
                ) : (
                  item.canUndo && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-700 hover:text-red-800 dark:text-red-400"
                      onClick={() => {
                        action.setFailure(null);
                        setTarget(item);
                      }}
                      data-testid="import-undo"
                    >
                      {t('history.undo')}
                    </Button>
                  )
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ConfirmDialog
        open={target !== null}
        title={t('undo.title', { n: target?.studentCount ?? 0 })}
        description={t('undo.body')}
        confirmLabel={t('history.undo')}
        destructive
        pending={action.pending}
        errorCode={action.failure?.code}
        onCancel={() => setTarget(null)}
        onConfirm={() =>
          target &&
          action.run(() => undo({ tenantId, establishmentId, importId: target.id }), {
            onSuccess: () => setTarget(null),
          })
        }
        testId="undo-dialog"
      />
    </Card>
  );
}
