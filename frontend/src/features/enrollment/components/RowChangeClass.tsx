'use client';

import { ResultToast } from '@/components/ResultToast';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { displayName } from '@/features/students/names';
import type { PersonNames } from '@/features/students/types';
import type { EnrollmentList } from '../types';
import { useBff } from '../use-bff';
import { ChangeClassDialog, type EnrollmentActions } from './ChangeClassDialog';

export type RowChangeClassProps = {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  student: PersonNames & { id: string };
  actions: EnrollmentActions;
};

/** "Changer de classe" in a class list: loads the student's enrollment, then opens the dialog. */
export function RowChangeClass({
  tenantId,
  establishmentId,
  academicYearId,
  student,
  actions,
}: RowChangeClassProps) {
  const t = useTranslations('enrollment');
  const locale = useLocale();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const load = useBff<EnrollmentList>('/bff/enrollments', open ? { studentId: student.id } : null, {
    reloadKey,
  });
  const name = displayName(student, locale, 'natural').text;
  const enrollment = load.data?.content.find((e) => e.academicYearId === academicYearId) ?? null;
  const failed =
    load.status === 'error' ||
    load.status === 'expired' ||
    (load.status === 'ready' && !enrollment);
  return (
    // The row opens the student's page on click: not from here.
    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Button
        variant="ghost"
        size="sm"
        disabled={!hydrated || load.status === 'loading'}
        aria-label={t('change.actionFor', { name })}
        onClick={() => {
          setReloadKey((k) => k + 1);
          setOpen(true);
        }}
        data-testid="row-change-class"
      >
        {t('change.title')}
      </Button>
      {open && failed && (
        <ResultToast
          tone="destructive"
          text={load.status === 'expired' ? t('sessionExpired') : t('loadError')}
          trigger={reloadKey}
        />
      )}
      {open && enrollment && (
        <ChangeClassDialog
          tenantId={tenantId}
          student={{ id: student.id, name }}
          establishmentId={establishmentId}
          enrollment={enrollment}
          stay
          actions={actions}
          onClose={() => setOpen(false)}
        />
      )}
    </span>
  );
}
