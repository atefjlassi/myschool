'use client';

import { Trash2Icon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { deleteAcademicYear } from './actions';
import { FormFeedback } from '@/components/FormFeedback';
import type { AcademicYear } from './types';
import { useSetupAction } from './use-setup-action';

/** Settings: delete a year without offered levels (`409 academicYear.inUse` otherwise). */
export function AcademicYearDeleteButton({
  tenantId,
  establishmentId,
  year,
  action,
}: {
  tenantId: string;
  establishmentId: string;
  year: AcademicYear;
  action: typeof deleteAcademicYear;
}) {
  const t = useTranslations('setup');
  const [open, setOpen] = useState(false);
  const { pending, failure, run } = useSetupAction();

  function confirm() {
    setOpen(false);
    run(() =>
      action({ tenantId, establishmentId, academicYearId: year.id, version: year.version }),
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <FormFeedback failure={failure} testId="year-delete" />
      <div>
        <Button variant="ghost" onClick={() => setOpen(true)} data-testid="year-delete">
          <Trash2Icon data-icon="inline-start" />
          {t('academicYear.delete', { label: year.label })}
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={t('common.cancel')}>
          <DialogHeader>
            <DialogTitle>{t('academicYear.deleteTitle')}</DialogTitle>
            <DialogDescription>
              {t('academicYear.deleteDescription', { label: year.label })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={confirm}
              disabled={pending}
              data-testid="year-delete-confirm"
            >
              {t('common.delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
