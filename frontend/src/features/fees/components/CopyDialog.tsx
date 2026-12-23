'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { FieldSelect } from '@/components/FieldSelect';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useSetupAction } from '@/features/setup/use-setup-action';
import type { createPlan } from '../actions';
import type { ActionResult, CopySource, PlanRef } from '../types';
import { Failure } from './bits';

/** AC-8: the plan of another year or establishment, as a draft. What does not match is listed. */
export function CopyDialog({
  planRef,
  sources,
  action,
  onClose,
  onDone,
}: {
  planRef: PlanRef;
  sources: CopySource[];
  action: typeof createPlan;
  onClose: () => void;
  onDone: (notCopied: string[]) => void;
}) {
  const t = useTranslations('feePlan');
  const [index, setIndex] = useState('0');
  const { pending, failure, run } = useSetupAction();
  const source = sources[Number(index)];
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t('actions.cancel')}
        className={SHEET_CONTENT}
        data-testid="copy-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t('copy.title')}</DialogTitle>
          <DialogDescription>{t('copy.help')}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            run<ActionResult>(
              () =>
                action(planRef, {
                  establishmentId: source.establishmentId,
                  academicYearId: source.academicYearId,
                }),
              { onSuccess: (r) => onDone((r.ok && r.notCopied) || []) },
            );
          }}
        >
          <Failure failure={failure} />
          <FieldSelect
            id="copy-from"
            label={t('copy.from')}
            value={index}
            onValueChange={setIndex}
            options={sources.map((s, i) => ({ value: String(i), label: s.label }))}
            data-testid="copy-from"
          />
          <DialogFooter className={SHEET_FOOTER}>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('actions.cancel')}
            </Button>
            <Button type="submit" disabled={pending} data-testid="copy-save">
              {pending ? t('actions.saving') : t('copy.confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
