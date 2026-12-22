'use client';

import { CheckIcon, PencilIcon, PlusIcon, Trash2Icon, TriangleAlertIcon } from 'lucide-react';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Link, useRouter } from '@/i18n/navigation';
import { type EstablishmentStep, stepHref } from './steps';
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

export type EstablishmentSummary = {
  yearLabel: string | null;
  classes: number;
  /** `null`: could not be loaded. */
  activeStudents: number | null;
  missing: EstablishmentStep[];
};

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
 * Step 2 / Settings "Établissements" (AC-2, AC-10): cards plus an add/edit dialog, or the identity
 * of one establishment on its overview page.
 * Only the owner creates, edits or deletes (`canManage`; the API refuses it to a DIRECTOR).
 * The open dialog and its input are kept as a draft (AC-11).
 */
export function EstablishmentsManager({
  tenantId,
  establishments,
  cycles,
  organization,
  canManage,
  view,
  summaries,
  previousHref,
  actions,
}: {
  tenantId: string;
  establishments: Establishment[];
  cycles: CatalogCycle[];
  organization: { legalNameFr: string; legalNameAr?: string | null };
  canManage: boolean;
  /** Wizard step, the settings list, or the overview of one establishment. */
  view: 'wizard' | 'list' | 'detail';
  /** Settings list: the state of each establishment, by id. */
  summaries?: Record<string, EstablishmentSummary>;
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
  const router = useRouter();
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
    list.run(
      () => actions.remove({ tenantId, establishmentId: target.id, version: target.version }),
      { onSuccess: () => view === 'detail' && router.push('/settings/establishments') },
    );
  }

  function manageButtons(e: Establishment) {
    return (
      <>
        <Button
          variant="outline"
          size="sm"
          onClick={() => openEdit(e)}
          aria-label={`${t('common.edit')} ${e.nameFr}`}
          data-testid="establishment-edit"
        >
          <PencilIcon />
          {t('common.edit')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setToDelete(e)}
          aria-label={`${t('common.delete')} ${e.nameFr}`}
          data-testid="establishment-delete"
        >
          <Trash2Icon />
          {t('common.delete')}
        </Button>
      </>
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
      {canManage && view === 'list' && (
        <Button
          className="h-11 w-full sm:w-auto sm:self-start"
          onClick={openCreate}
          data-testid="establishment-add"
        >
          <PlusIcon />
          {t('establishments.add')}
        </Button>
      )}
      {establishments.length === 0 ? (
        <p
          data-testid="establishments-empty"
          className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-600 dark:border-gray-700 dark:text-gray-400"
        >
          {t('establishments.empty')}
        </p>
      ) : view === 'detail' ? (
        establishments.map((e) => (
          <Identity
            key={e.id}
            establishment={e}
            cycles={e.cycles.map(cycleLabel).join(', ')}
            actions={canManage && manageButtons(e)}
          />
        ))
      ) : (
        <ul className="grid gap-4 md:grid-cols-2" data-testid="establishment-list">
          {establishments.map((e) => (
            <li
              key={e.id}
              data-testid="establishment-card"
              className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-theme-xs sm:p-5 dark:border-gray-800 dark:bg-white/3"
            >
              <div className="flex flex-col gap-0.5">
                <h2
                  data-testid="establishment-name"
                  className="font-semibold text-gray-800 dark:text-white/90"
                >
                  {e.nameFr}
                </h2>
                {e.nameAr && (
                  <span lang="ar" className="text-start text-sm text-gray-600 dark:text-gray-400">
                    <bdi>{e.nameAr}</bdi>
                  </span>
                )}
              </div>
              {view === 'list' ? (
                <SummaryDetails
                  summary={summaries?.[e.id]}
                  cycles={e.cycles.map(cycleLabel).join(', ')}
                />
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {e.cycles.map((c) => (
                    <li key={c}>
                      <Badge color="info" size="sm">
                        {cycleLabel(c)}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
              {view === 'wizard' && (!e.nameAr || !e.directorNameAr) && (
                <WarningCallout testId="establishment-card-warning">
                  {!e.nameAr && <span>{t('establishments.warnNameAr')}</span>}
                  {!e.directorNameAr && <span>{t('establishments.warnDirectorNameAr')}</span>}
                </WarningCallout>
              )}
              <div className="mt-auto flex flex-wrap gap-2">
                {view === 'list' ? (
                  <>
                    <Link
                      href={`/settings/establishments/${e.id}`}
                      aria-label={`${t('establishments.open')} ${e.nameFr}`}
                      className={buttonVariants({ variant: 'outline', className: 'h-11' })}
                      data-testid="establishment-open"
                    >
                      {t('establishments.open')}
                    </Link>
                    {summaries?.[e.id]?.missing[0] && (
                      <Link
                        href={stepHref({
                          step: summaries[e.id].missing[0],
                          establishmentId: e.id,
                        })}
                        className={buttonVariants({ className: 'h-11' })}
                        data-testid="establishment-finish"
                      >
                        {t('establishments.finish')}
                      </Link>
                    )}
                  </>
                ) : (
                  canManage && manageButtons(e)
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {canManage && view === 'wizard' && (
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

      {view === 'wizard' && (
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

/** Settings card: is the setup finished, and the year, classes and students of the establishment. */
function SummaryDetails({ summary, cycles }: { summary?: EstablishmentSummary; cycles: string }) {
  const t = useTranslations('setup');
  const facts: Array<[string, React.ReactNode]> = [
    [t('establishments.cycle'), cycles],
    [
      t('steps.ACADEMIC_YEAR'),
      <bdi key="year" dir="ltr">
        {summary?.yearLabel ?? '—'}
      </bdi>,
    ],
    [t('steps.CLASSES'), summary?.classes ?? '—'],
    [t('establishments.activeStudents'), summary?.activeStudents ?? '—'],
  ];
  return (
    <>
      {summary &&
        (summary.missing.length === 0 ? (
          <Badge color="success" size="sm" data-testid="establishment-ready">
            <CheckIcon aria-hidden className="size-3.5" />
            {t('establishments.ready')}
          </Badge>
        ) : (
          <Badge color="warning" size="sm" data-testid="establishment-missing">
            <TriangleAlertIcon aria-hidden className="size-3.5" />
            {t('establishments.missing', {
              count: summary.missing.length,
              steps: summary.missing.map((step) => t(`steps.${step}`)).join(', '),
            })}
          </Badge>
        ))}
      <dl className="grid grid-cols-2 gap-3 text-sm">
        {facts.map(([term, value]) => (
          <div key={term}>
            <dt className="text-gray-600 dark:text-gray-400">{term}</dt>
            <dd className="font-medium text-gray-800 tabular-nums dark:text-white/90">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** Overview page: names, director and address in both languages, then the other details. */
function Identity({
  establishment: e,
  cycles,
  actions,
}: {
  establishment: Establishment;
  cycles: string;
  actions: React.ReactNode;
}) {
  const t = useTranslations('setup');
  const bilingual: Array<[string, string, string | null | undefined, string | null | undefined]> = [
    ['name', t('establishments.establishment'), e.nameFr, e.nameAr],
    ['director', t('establishments.director'), e.directorNameFr, e.directorNameAr],
    ['address', t('establishments.address'), e.addressFr, e.addressAr],
  ];
  const details: Array<[string, React.ReactNode]> = [
    [t('establishments.cycle'), cycles],
    [t('fields.phone'), e.phone ? <bdi dir="ltr">{e.phone}</bdi> : null],
    [
      t('establishments.authorizationNumber'),
      e.authorizationNumber ? <bdi dir="ltr">{e.authorizationNumber}</bdi> : null,
    ],
  ];
  const missing = <span className="text-gray-500">{t('establishments.notProvided')}</span>;
  return (
    <section className="flex flex-col gap-4" data-testid="establishment-identity">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-gray-800 dark:text-white/90">
          {t('establishments.identity')}
        </h2>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <Table>
        <TableHeader className="bg-gray-50 dark:bg-white/3">
          <TableRow>
            <TableHead>
              <span className="sr-only">{t('establishments.identity')}</span>
            </TableHead>
            <TableHead>{t('establishments.french')}</TableHead>
            <TableHead>{t('establishments.arabic')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {bilingual.map(([key, term, french, arabic]) => (
            <TableRow key={key}>
              <TableHead scope="row">{term}</TableHead>
              <TableCell>
                {french ? (
                  <bdi lang="fr" data-testid={key === 'name' ? 'establishment-name' : undefined}>
                    {french}
                  </bdi>
                ) : (
                  missing
                )}
              </TableCell>
              <TableCell>{arabic ? <bdi lang="ar">{arabic}</bdi> : missing}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <dl className="grid gap-4 text-sm sm:grid-cols-3">
        {details.map(([term, value]) => (
          <div key={term}>
            <dt className="text-gray-600 dark:text-gray-400">{term}</dt>
            <dd className="font-medium text-gray-800 dark:text-white/90">{value ?? missing}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
