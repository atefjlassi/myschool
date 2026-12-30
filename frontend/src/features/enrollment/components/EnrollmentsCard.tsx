'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Notice } from '@/components/Notice';
import { Section } from '@/components/Section';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { label } from '@/features/setup/catalog-label';
import { establishmentName } from '@/features/students/names';
import { ltr } from '@/features/payments/format';
import type { EnrollmentList } from '../types';
import { ClassChip, WithoutClassBadge } from './bits';
import { ChangeClassDialog, type EnrollmentActions } from './ChangeClassDialog';

const day = (value: string) => ltr(value.split('-').reverse().join('/'));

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
  // With next year prepared too, each year has its own button in the list.
  const inRows = changeable.length > 1;

  return (
    <Section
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
        <ul className="flex flex-col divide-y" data-testid="enrollments-list">
          {content.flatMap((e) =>
            e.placements.map((p, i) => {
              const end = p.toDate ?? (e.yearEndDate < today ? e.yearEndDate : null);
              const future = p.fromDate > today;
              return (
                <li
                  key={`${e.id}-${p.fromDate}`}
                  data-testid="enrollment-row"
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
                    {p.schoolClass ? (
                      <ClassChip level={p.level} name={p.schoolClass.name} />
                    ) : (
                      <WithoutClassBadge />
                    )}
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-medium">
                        {t('card.levelYear', {
                          level: label(p.level, locale),
                          year: ltr(e.academicYearLabel),
                        })}
                      </span>
                      <span className="text-muted-foreground tabular-nums">
                        {end
                          ? t('card.period', { from: day(p.fromDate), to: day(end) })
                          : t(future ? 'card.starts' : 'card.since', { date: day(p.fromDate) })}
                      </span>
                      {e.establishment.id !== establishmentId && (
                        <span className="text-muted-foreground">
                          {establishmentName(e.establishment, locale)}
                        </span>
                      )}
                    </div>
                  </div>
                  {!end && (
                    <Badge variant={future ? 'secondary' : 'success'}>
                      {future ? t('card.future') : t('card.current')}
                    </Badge>
                  )}
                  {inRows && i === 0 && changeable.includes(e) && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!hydrated}
                      onClick={() => setOpen(e.id)}
                      data-testid="change-class"
                    >
                      {t('change.title')}
                    </Button>
                  )}
                </li>
              );
            }),
          )}
        </ul>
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
    </Section>
  );
}
