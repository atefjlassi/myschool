'use client';

import { CheckIcon, PencilIcon, PlusIcon, Trash2Icon, TriangleAlertIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { FormFeedback } from '@/components/FormFeedback';
import { TableFrame } from '@/components/TableFrame';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import { WarningCallout } from '@/components/WarningCallout';
import { Link, useRouter } from '@/i18n/navigation';
import type {
  completeStep,
  createEstablishments,
  deleteEstablishment,
  updateEstablishment,
} from './actions';
import { label } from './catalog-label';
import { EMPTY_ESTABLISHMENT, EstablishmentForm, type SplitChoice } from './EstablishmentForm';
import { establishmentItems, remainingCycles } from './establishment-split';
import type { EstablishmentValues } from './schemas';
import { type EstablishmentStep, stepHref } from './steps';
import type { ActionFailure, CatalogCycle, Establishment } from './types';
import { useSetupAction } from './use-setup-action';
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
          <PencilIcon data-icon="inline-start" />
          {t('common.edit')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setToDelete(e)}
          aria-label={`${t('common.delete')} ${e.nameFr}`}
          data-testid="establishment-delete"
        >
          <Trash2Icon data-icon="inline-start" />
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
          className="w-full sm:w-auto sm:self-start"
          onClick={openCreate}
          data-testid="establishment-add"
        >
          <PlusIcon data-icon="inline-start" />
          {t('establishments.add')}
        </Button>
      )}
      {establishments.length === 0 ? (
        <EmptyState testId="establishments-empty" title={t('establishments.empty')} />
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
          {establishments.map((e) =>
            view === 'list' ? (
              <li key={e.id} data-testid="establishment-card" className="flex min-w-0">
                <Card className="w-full">
                  <CardHeader>
                    <EstablishmentNames establishment={e} />
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col gap-4">
                    <SummaryDetails
                      summary={summaries?.[e.id]}
                      cycles={e.cycles.map(cycleLabel).join(', ')}
                    />
                  </CardContent>
                  <CardFooter className="flex-wrap gap-2">
                    <Link
                      href={`/settings/establishments/${e.id}`}
                      aria-label={`${t('establishments.open')} ${e.nameFr}`}
                      className={buttonVariants({ variant: 'outline' })}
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
                        className={buttonVariants()}
                        data-testid="establishment-finish"
                      >
                        {t('establishments.finish')}
                      </Link>
                    )}
                  </CardFooter>
                </Card>
              </li>
            ) : (
              <li
                key={e.id}
                data-testid="establishment-card"
                className="flex min-w-0 flex-col gap-3 rounded-lg border p-3"
              >
                <EstablishmentNames establishment={e} />
                <ul className="flex flex-wrap gap-1.5">
                  {e.cycles.map((c) => (
                    <li key={c}>
                      <Badge variant="info">{cycleLabel(c)}</Badge>
                    </li>
                  ))}
                </ul>
                {(!e.nameAr || !e.directorNameAr) && (
                  <WarningCallout testId="establishment-card-warning">
                    {!e.nameAr && <span>{t('establishments.warnNameAr')}</span>}
                    {!e.directorNameAr && <span>{t('establishments.warnDirectorNameAr')}</span>}
                  </WarningCallout>
                )}
                {canManage && (
                  <div className="mt-auto flex flex-wrap gap-2">{manageButtons(e)}</div>
                )}
              </li>
            ),
          )}
        </ul>
      )}

      {canManage && view === 'wizard' && (
        <div>
          <Button variant="outline" onClick={openCreate} data-testid="establishment-add">
            <PlusIcon data-icon="inline-start" />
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

function EstablishmentNames({ establishment: e }: { establishment: Establishment }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <CardTitle>
        <h2 data-testid="establishment-name">{e.nameFr}</h2>
      </CardTitle>
      {e.nameAr && (
        <CardDescription lang="ar" className="text-start">
          <bdi>{e.nameAr}</bdi>
        </CardDescription>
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
          <Badge variant="success" data-testid="establishment-ready">
            <CheckIcon data-icon="inline-start" aria-hidden />
            {t('establishments.ready')}
          </Badge>
        ) : (
          // The list of steps is longer than a phone is wide: this badge wraps.
          <Badge
            variant="warning"
            className="h-auto max-w-full shrink justify-start text-start whitespace-normal"
            data-testid="establishment-missing"
          >
            <TriangleAlertIcon data-icon="inline-start" aria-hidden />
            {t('establishments.missing', {
              count: summary.missing.length,
              steps: summary.missing.map((step) => t(`steps.${step}`)).join(', '),
            })}
          </Badge>
        ))}
      <dl className="grid grid-cols-2 gap-3 text-sm">
        {facts.map(([term, value]) => (
          <div key={term}>
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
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
  const missing = <span className="text-muted-foreground">{t('establishments.notProvided')}</span>;
  return (
    <section className="flex flex-col gap-4" data-testid="establishment-identity">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-medium">{t('establishments.identity')}</h2>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <TableFrame>
        <Table>
          <TableHeader>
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
      </TableFrame>
      <dl className="grid gap-4 text-sm sm:grid-cols-3">
        {details.map(([term, value]) => (
          <div key={term}>
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="font-medium">{value ?? missing}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
