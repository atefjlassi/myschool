'use client';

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
  const [added, setAdded] = useState(0);
  return (
    <>
      <span role="status" className="text-sm text-green-700 dark:text-green-400">
        {added > 0 && t('add.done', { n: added })}
      </span>
      {fixedClassId ? (
        <Button
          className="h-11 w-full sm:w-auto"
          disabled={!hydrated}
          onClick={() => setOpen(true)}
          data-testid="class-add-students"
        >
          <PlusIcon />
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
            setAdded(n);
            router.refresh();
          }}
        />
      )}
    </>
  );
}
