'use client';

import { ResultToast } from '@/components/ResultToast';
import { PlusIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { useRouter } from '@/i18n/navigation';
import type { addStudentsToClass } from '../actions';
import type { ClassOverviewLevel } from '../types';
import { AddStudentsDialog } from './AddStudentsDialog';

/**
 * "Les placer" of a level (without `fixedClassId`) and "Ajouter des élèves" of a class: opens the
 * dialog, then says how many students were added.
 */
export function PlaceStudentsButton({
  fixedClassId,
  ...dialog
}: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  yearStart: string;
  level: ClassOverviewLevel;
  fixedClassId?: string;
  action: typeof addStudentsToClass;
}) {
  const t = useTranslations('enrollment');
  const router = useRouter();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<{ count: number } | null>(null);
  return (
    <>
      {added && (
        <ResultToast
          tone="success"
          text={t('add.done', { n: added.count })}
          trigger={added}
          testId="students-added"
        />
      )}
      {fixedClassId ? (
        <Button
          className="w-full sm:w-auto"
          disabled={!hydrated}
          onClick={() => setOpen(true)}
          data-testid="class-add-students"
        >
          <PlusIcon data-icon="inline-start" />
          {t('add.action')}
        </Button>
      ) : (
        <Button
          variant="outline"
          disabled={!hydrated}
          onClick={() => setOpen(true)}
          data-testid={`place-${dialog.level.level.shortCode}`}
        >
          {t('place')}
        </Button>
      )}
      {open && (
        <AddStudentsDialog
          {...dialog}
          fixedClassId={fixedClassId}
          onClose={() => setOpen(false)}
          onDone={(n) => {
            setOpen(false);
            setAdded(n > 0 ? { count: n } : null);
            router.refresh();
          }}
        />
      )}
    </>
  );
}
