'use client';

import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Link } from '@/i18n/navigation';
import type {
  completeStep,
  createEstablishments,
  deleteEstablishment,
  updateEstablishment,
} from './actions';
import { label } from './catalog-label';
import { EMPTY_ESTABLISHMENT, EstablishmentForm, type SplitChoice } from './EstablishmentForm';
import { establishmentItems, remainingCycles } from './establishment-split';
import { FormFeedback } from '@/components/FormFeedback';
import type { EstablishmentValues } from './schemas';
import type { ActionFailure, CatalogCycle, Establishment } from './types';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import { useSetupAction } from './use-setup-action';
import { WarningCallout } from '@/components/WarningCallout';
import { WizardNav } from './WizardNav';

function valuesOf(e: Establishment): EstablishmentValues {
  return {
    nameFr: e.nameFr,
    nameAr: e.nameAr ?? '',
    cycles: [...e.cycles],
    addressFr: e.addressFr ?? '',
    addressAr: e.addressAr ?? '',
    phone: e.phone ?? '',
    directorNameFr: e.directorNameFr ?? '',
    directorNameAr: e.directorNameAr ?? '',
    authorizationNumber: e.authorizationNumber ?? '',
  };
}

type DialogDraft = {
  open: boolean;
  editingId: string | null;
  values: EstablishmentValues;
  split: SplitChoice;
  /** A one-per-cycle creation partly succeeded: the retry stays one-per-cycle. */
  splitStarted?: boolean;
};

const CLOSED: DialogDraft = {
  open: false,
  editingId: null,
  values: EMPTY_ESTABLISHMENT,
  split: 'same',
};

/**
 * Step 2 / Settings "Établissements" (AC-2, AC-10, design §8.4): cards plus an add/edit dialog.
 * Only the owner creates, edits or deletes (`canManage`; the API refuses it to a DIRECTOR).
 * The open dialog and its input are kept as a draft (AC-11).
 */
export function EstablishmentsManager({
  tenantId,
  mode,
  establishments,
  cycles,
  organization,
  canManage,
  allowCreate = true,
  previousHref,
  actions,
}: {
  tenantId: string;
  mode: 'wizard' | 'settings';
  establishments: Establishment[];
  cycles: CatalogCycle[];
  organization: { legalNameFr: string; legalNameAr?: string | null };
  canManage: boolean;
  /** Settings detail page: edit/delete only. */
  allowCreate?: boolean;
  previousHref?: string | null;
  actions: {
    create: typeof createEstablishments;
    update: typeof updateEstablishment;
    remove: typeof deleteEstablishment;
    complete: typeof completeStep;
  };
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const [dialog, setDialog, clearDialog] = useFormDraft<DialogDraft>(
    draftKey(tenantId, 'establishment-dialog'),
    CLOSED,
  );
  const [formFailure, setFormFailure] = useState<ActionFailure | null>(null);
  const [toDelete, setToDelete] = useState<Establishment | null>(null);
  const save = useSetupAction();
  const list = useSetupAction();
  const editing = establishments.find((e) => e.id === dialog.editingId) ?? null;
  const cycleLabel = (code: string) => {
    const cycle = cycles.find((c) => c.code === code);
    return cycle ? label(cycle, locale) : code;
  };

  function openCreate() {
    setFormFailure(null);
    setDialog({ ...CLOSED, open: true });
  }

  function openEdit(e: Establishment) {
    setFormFailure(null);
    setDialog({ open: true, editingId: e.id, values: valuesOf(e), split: 'same' });
  }

  function submit() {
    const values = dialog.values;
    if (editing) {
      save.run(
        () =>
          actions.update({
            tenantId,
            establishmentId: editing.id,
            version: editing.version,
            initial: valuesOf(editing),
            values,
          }),
        { onSuccess: clearDialog, onFailure: setFormFailure },
      );
      return;
    }
    // Decided from the dialog, not from the list: after a partial failure the first
    // establishments exist, and the retry must still create one per remaining cycle.
    const splitting =
      dialog.split === 'split' && (values.cycles.length >= 2 || !!dialog.splitStarted);
    const items = establishmentItems(values, cycles, splitting);
    save.run(() => actions.create({ tenantId, items }), {
      onSuccess: clearDialog,
      onFailure: (failure) => {
        setFormFailure(failure);
        const created = (failure as ActionFailure & { created?: number }).created ?? 0;
        if (splitting && created > 0) {
          setDialog((d) => ({
            ...d,
            splitStarted: true,
            values: { ...d.values, cycles: remainingCycles(d.values, cycles, created) },
          }));
        }
      },
    });
  }

  function confirmDelete() {
    if (!toDelete) return;
    const target = toDelete;
    setToDelete(null);
    list.run(() =>
      actions.remove({ tenantId, establishmentId: target.id, version: target.version }),
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <FormFeedback failure={list.failure} testId="establishments" />
      {!organization.legalNameAr && (
        <WarningCallout testId="warning-legal-name-ar">
          {t('establishments.warnLegalNameAr')}
        </WarningCallout>
      )}
      {establishments.length === 0 ? (
        <p
          data-testid="establishments-empty"
          className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-gray-700"
        >
          {t('establishments.empty')}
        </p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2" data-testid="establishment-list">
          {establishments.map((e) => (
            <li
              key={e.id}
              data-testid="establishment-card"
              className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-theme-xs dark:border-gray-800 dark:bg-white/3"
            >
              <div className="flex flex-col gap-0.5">
                <strong
                  data-testid="establishment-name"
                  className="text-gray-800 dark:text-white/90"
                >
                  {e.nameFr}
                </strong>
                {e.nameAr && (
                  <span
                    dir="rtl"
                    lang="ar"
                    className="text-start text-sm text-gray-600 dark:text-gray-400"
                  >
                    {e.nameAr}
                  </span>
                )}
              </div>
              <ul className="flex flex-wrap gap-1.5">
                {e.cycles.map((c) => (
                  <li key={c}>
                    <Badge color="info" size="sm">
                      {cycleLabel(c)}
                    </Badge>
                  </li>
                ))}
              </ul>
              {(!e.nameAr || !e.directorNameAr) && (
                <WarningCallout testId="establishment-card-warning">
                  {!e.nameAr && <span>{t('establishments.warnNameAr')}</span>}
                  {!e.directorNameAr && <span>{t('establishments.warnDirectorNameAr')}</span>}
                </WarningCallout>
              )}
              <div className="mt-auto flex flex-wrap gap-2">
                {mode === 'settings' && (
                  <Link
                    href={`/settings/establishments/${e.id}`}
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    data-testid="establishment-open"
                  >
                    {t('establishments.open')}
                  </Link>
                )}
                {canManage && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEdit(e)}
                      data-testid="establishment-edit"
                    >
                      <PencilIcon />
                      {t('common.edit')}
                    </Button>
                    {allowCreate && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setToDelete(e)}
                        data-testid="establishment-delete"
                      >
                        <Trash2Icon />
                        {t('common.delete')}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {canManage && allowCreate && (
        <div>
          <Button variant="outline" onClick={openCreate} data-testid="establishment-add">
            <PlusIcon />
            {t('establishments.add')}
          </Button>
        </div>
      )}

      <Dialog open={dialog.open} onOpenChange={(open) => !open && clearDialog()}>
        <DialogContent
          closeLabel={t('common.cancel')}
          className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
          data-testid="establishment-dialog"
        >
          <DialogHeader>
            <DialogTitle>
              {editing ? t('establishments.editTitle') : t('establishments.addTitle')}
            </DialogTitle>
          </DialogHeader>
          <FormFeedback failure={formFailure} testId="establishment-form" />
          <EstablishmentForm
            values={dialog.values}
            onChange={(values) => setDialog((d) => ({ ...d, values }))}
            cycles={cycles}
            organization={organization}
            errors={formFailure?.fieldErrors}
            showSplit={!editing && (establishments.length === 0 || dialog.split === 'split')}
            minSplitCycles={dialog.splitStarted ? 1 : 2}
            split={dialog.split}
            onSplitChange={(split) => setDialog((d) => ({ ...d, split }))}
            pending={save.pending}
            onSubmit={submit}
            onCancel={clearDialog}
            submitLabel={editing ? t('common.save') : t('establishments.create')}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <DialogContent closeLabel={t('common.cancel')} data-testid="establishment-delete-dialog">
          <DialogHeader>
            <DialogTitle>{t('establishments.deleteTitle')}</DialogTitle>
            <DialogDescription>
              {t('establishments.deleteDescription', { name: toDelete?.nameFr ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setToDelete(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              data-testid="establishment-delete-confirm"
            >
              {t('common.delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {mode === 'wizard' && (
        <WizardNav
          mode="wizard"
          previousHref={previousHref}
          pending={list.pending}
          onNext={() => list.run(() => actions.complete({ tenantId, step: 'ESTABLISHMENTS' }))}
        />
      )}
    </div>
  );
}
