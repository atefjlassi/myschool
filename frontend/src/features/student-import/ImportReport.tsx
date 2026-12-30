'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Figures } from '@/components/Figures';
import { Section } from '@/components/Section';
import { TableFrame } from '@/components/TableFrame';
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
    <div className="flex flex-col gap-8" data-testid="import-report">
      <Figures
        figures={figures.map(([key, value]) => ({
          key,
          label: t(`report.${key}`),
          value,
          testId: `report-${key}`,
        }))}
      />
      {!item.undoneAt && (
        <Section title={t('report.next')} className="border-t pt-8">
          {(
            [
              ['classes', `/classes?establishment=${establishmentId}`, 'default'],
              ['files', '/students?status=INCOMPLETE', 'outline'],
            ] as const
          ).map(([key, href, variant]) => (
            <div key={key} className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 basis-60">
                <p className="font-medium">{t(`report.${key}Title`)}</p>
                <p className="text-muted-foreground">{t(`report.${key}Body`)}</p>
              </div>
              <Link
                href={href}
                className={buttonVariants({ variant })}
                data-testid={`report-${key}`}
              >
                {t(`report.${key}Open`)}
              </Link>
            </div>
          ))}
        </Section>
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
    <Section title={t('history.title')} testId="import-history">
      <TableFrame>
        <Table>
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
                {/* On a phone the date wraps, so that "Annuler l'import" is never cut off. */}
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
                <TableCell className="ps-0 text-end">
                  {item.undoneAt ? (
                    <Badge variant="outline" data-testid="import-undone">
                      {t('history.undone')}
                    </Badge>
                  ) : (
                    item.canUndo && (
                      <Button
                        variant="ghost"
                        size="sm"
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
      </TableFrame>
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
    </Section>
  );
}
