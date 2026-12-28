'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Notice } from '@/components/Notice';
import { SectionCard } from '@/components/SectionCard';
import { TableFrame } from '@/components/TableFrame';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useHydrated } from '@/components/use-hydrated';
import { label } from '@/features/setup/catalog-label';
import { establishmentName } from '@/features/students/names';
import type { EnrollmentList } from '../types';
import { ClassName, WithoutClassBadge } from './bits';
import { ChangeClassDialog, type EnrollmentActions } from './ChangeClassDialog';

const day = (value: string) => value.split('-').reverse().join('/');

/**
 * "Scolarité" of the student page (F-103 AC-8, AC-18): every level and class with its dates, most
 * recent first, "Changer de classe" and "Inscrire en classe".
 */
export function EnrollmentsCard({
  tenantId,
  student,
  establishmentId,
  today,
  enrollments,
  actions,
}: {
  tenantId: string;
  student: { id: string; name: string };
  /** Where the student's file is today. */
  establishmentId: string;
  today: string;
  /** `null`: failed to load. */
  enrollments: EnrollmentList | null;
  actions: EnrollmentActions;
}) {
  const t = useTranslations('enrollment');
  const locale = useLocale();
  const hydrated = useHydrated();
  /** An enrollment id, or `new`. */
  const [open, setOpen] = useState<string | null>(null);
  const content = enrollments?.content ?? [];
  const changeable = content.filter((e) => e.allowedActions.includes('CHANGE_CLASS'));
  const editing = content.find((e) => e.id === open) ?? null;
  // With next year prepared too, each year has its own button in the table.
  const inRows = changeable.length > 1;

  return (
    <SectionCard
      title={t('card.title')}
      testId="enrollments-card"
      actions={
        <div className="flex flex-wrap justify-end gap-2">
          {enrollments?.canEnroll && (
            <Button
              variant={changeable.length > 0 ? 'outline' : 'default'}
              disabled={!hydrated}
              onClick={() => setOpen('new')}
              data-testid="enroll-student"
            >
              {t('enroll.title')}
            </Button>
          )}
          {!inRows &&
            changeable.map((e) => (
              <Button
                key={e.id}
                variant="outline"
                disabled={!hydrated}
                onClick={() => setOpen(e.id)}
                data-testid="change-class"
              >
                {t('change.title')}
              </Button>
            ))}
        </div>
      }
    >
      {!enrollments ? (
        <Notice tone="destructive" role="alert" testId="enrollments-error">
          {t('loadError')}
        </Notice>
      ) : content.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="enrollments-empty">
          {t('card.empty')}
        </p>
      ) : (
        <TableFrame>
          <Table data-testid="enrollments-table">
            <TableHeader>
              <TableRow>
                <TableHead>{t('fields.year')}</TableHead>
                <TableHead>{t('fields.level')}</TableHead>
                <TableHead>{t('fields.class')}</TableHead>
                <TableHead className="hidden sm:table-cell">{t('card.from')}</TableHead>
                <TableHead className="hidden sm:table-cell">{t('card.to')}</TableHead>
                {inRows && (
                  <TableHead>
                    <span className="sr-only">{t('change.title')}</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {content.flatMap((e) =>
                e.placements.map((p, i) => {
                  const end = p.toDate ?? (e.yearEndDate < today ? e.yearEndDate : null);
                  const until = end ? (
                    <bdi dir="ltr">{day(end)}</bdi>
                  ) : (
                    <Badge variant="success">
                      {p.fromDate > today ? t('card.future') : t('card.current')}
                    </Badge>
                  );
                  return (
                    <TableRow key={`${e.id}-${p.fromDate}`} data-testid="enrollment-row">
                      <TableCell className="align-top whitespace-nowrap">
                        <bdi dir="ltr">{e.academicYearLabel}</bdi>
                      </TableCell>
                      <TableCell className="align-top">
                        {label(p.level, locale)}
                        {e.establishment.id !== establishmentId && (
                          <span className="block text-muted-foreground">
                            {establishmentName(e.establishment, locale)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="align-top">
                        {p.schoolClass ? (
                          <ClassName name={p.schoolClass.name} className="font-medium" />
                        ) : (
                          <WithoutClassBadge />
                        )}
                        <span className="mt-0.5 block text-xs text-muted-foreground sm:hidden">
                          <bdi dir="ltr" className="whitespace-nowrap">
                            {day(p.fromDate)} –
                          </bdi>{' '}
                          <span className="whitespace-nowrap">{until}</span>
                        </span>
                      </TableCell>
                      <TableCell className="hidden align-top whitespace-nowrap tabular-nums sm:table-cell">
                        <bdi dir="ltr">{day(p.fromDate)}</bdi>
                      </TableCell>
                      <TableCell className="hidden align-top whitespace-nowrap tabular-nums sm:table-cell">
                        {until}
                      </TableCell>
                      {inRows && (
                        <TableCell className="text-end align-top">
                          {i === 0 && changeable.includes(e) && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={!hydrated}
                              onClick={() => setOpen(e.id)}
                              data-testid="change-class"
                            >
                              {t('change.title')}
                            </Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                }),
              )}
            </TableBody>
          </Table>
        </TableFrame>
      )}
      {(open === 'new' || editing) && (
        <ChangeClassDialog
          key={`${open}-${editing?.version ?? 0}`}
          tenantId={tenantId}
          student={student}
          establishmentId={editing?.establishment.id ?? establishmentId}
          enrollment={editing}
          takenYearIds={content.filter((e) => !e.endedOn).map((e) => e.academicYearId)}
          actions={actions}
          onClose={() => setOpen(null)}
        />
      )}
    </SectionCard>
  );
}
