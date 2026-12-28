'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FieldErrorText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import { InUseDialog } from '@/components/InUseDialog';
import { TableFrame } from '@/components/TableFrame';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { deleteOfferedLevel, updateOfferedLevel } from './actions';
import { ActiveBadge } from './ActiveBadge';
import { label } from './catalog-label';
import type { OfferedLevel } from './types';
import { useSetupAction } from './use-setup-action';

type Row = { labelFr: string; labelAr: string; shortCode: string };

/**
 * "Personnaliser" (design §6.3, §8.4): labels and short code of each offered level, activation
 * (deactivating cascades to its classes, confirmed with their count) and deletion (in use → the
 * in-use dialog offers deactivation, AC-8).
 */
export function OfferedLevelsTable({
  tenantId,
  establishmentId,
  academicYearId,
  offered,
  classCounts,
  actions,
}: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  offered: OfferedLevel[];
  classCounts: Record<string, number>;
  actions: { update: typeof updateOfferedLevel; remove: typeof deleteOfferedLevel };
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const [edits, setEdits] = useState<Record<string, Row>>({});
  const [confirm, setConfirm] = useState<OfferedLevel | null>(null);
  const [inUse, setInUse] = useState<OfferedLevel | null>(null);
  const [errorRow, setErrorRow] = useState<string | null>(null);
  const action = useSetupAction();

  const rowOf = (o: OfferedLevel): Row =>
    edits[o.id] ?? { labelFr: o.labelFr, labelAr: o.labelAr, shortCode: o.shortCode };
  const dirty = (o: OfferedLevel) => {
    const r = rowOf(o);
    return r.labelFr !== o.labelFr || r.labelAr !== o.labelAr || r.shortCode !== o.shortCode;
  };
  const edit = (o: OfferedLevel, field: keyof Row, value: string) =>
    setEdits((e) => ({ ...e, [o.id]: { ...rowOf(o), [field]: value } }));

  const ref = { tenantId, establishmentId, academicYearId };

  function save(o: OfferedLevel) {
    const r = rowOf(o);
    setErrorRow(o.id);
    action.run(
      () =>
        actions.update({
          ...ref,
          offeredLevelId: o.id,
          patch: { version: o.version, ...r },
        }),
      {
        onSuccess: () =>
          setEdits((e) => {
            const next = { ...e };
            delete next[o.id];
            return next;
          }),
      },
    );
  }

  function setActive(o: OfferedLevel, active: boolean) {
    setConfirm(null);
    setInUse(null);
    setErrorRow(o.id);
    action.run(() =>
      actions.update({ ...ref, offeredLevelId: o.id, patch: { version: o.version, active } }),
    );
  }

  function remove(o: OfferedLevel) {
    setErrorRow(o.id);
    action.run(() => actions.remove({ ...ref, offeredLevelId: o.id, version: o.version }), {
      onFailure: (f) => f.code === 'offeredLevel.inUse' && setInUse(o),
    });
  }

  const err = (o: OfferedLevel, field: string) =>
    errorRow === o.id ? action.failure?.fieldErrors?.[field] : undefined;

  return (
    <section className="flex flex-col gap-4" data-testid="offered-levels-table">
      <p className="text-sm text-muted-foreground">{t('levels.customizeHint')}</p>
      <FormFeedback
        failure={action.failure?.code === 'offeredLevel.inUse' ? null : action.failure}
        saved={action.saved}
        testId="offered-levels"
      />
      <TableFrame>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('levels.labelFr')}</TableHead>
              <TableHead>{t('levels.labelAr')}</TableHead>
              <TableHead>{t('levels.shortCode')}</TableHead>
              <TableHead>{t('common.status')}</TableHead>
              <TableHead>
                <span className="sr-only">{t('common.actions')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {offered.map((o) => {
              const r = rowOf(o);
              return (
                <TableRow key={o.id} data-testid="offered-level-row" data-code={o.shortCode}>
                  <TableCell className="min-w-56">
                    <Input
                      aria-label={t('levels.labelFr')}
                      value={r.labelFr}
                      onChange={(e) => edit(o, 'labelFr', e.target.value)}
                      maxLength={160}
                      dir="ltr"
                      lang="fr"
                    />
                    <FieldErrorText code={err(o, 'labelFr')} />
                  </TableCell>
                  <TableCell className="min-w-56">
                    <Input
                      aria-label={t('levels.labelAr')}
                      value={r.labelAr}
                      onChange={(e) => edit(o, 'labelAr', e.target.value)}
                      maxLength={160}
                      dir="rtl"
                      lang="ar"
                    />
                    <FieldErrorText code={err(o, 'labelAr')} />
                  </TableCell>
                  <TableCell className="w-28">
                    <Input
                      aria-label={t('levels.shortCode')}
                      value={r.shortCode}
                      onChange={(e) => edit(o, 'shortCode', e.target.value)}
                      maxLength={10}
                      dir="ltr"
                    />
                    <FieldErrorText code={err(o, 'shortCode')} />
                  </TableCell>
                  <TableCell>
                    <ActiveBadge active={o.active} />
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      {dirty(o) && (
                        <Button size="sm" onClick={() => save(o)} disabled={action.pending}>
                          {t('common.save')}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={action.pending}
                        data-testid="offered-level-toggle"
                        onClick={() =>
                          o.active && (classCounts[o.id] ?? 0) > 0
                            ? setConfirm(o)
                            : setActive(o, !o.active)
                        }
                      >
                        {o.active ? t('common.deactivate') : t('common.activate')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={action.pending}
                        onClick={() => remove(o)}
                        data-testid="offered-level-delete"
                      >
                        {t('common.delete')}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableFrame>

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent closeLabel={t('common.cancel')} data-testid="deactivate-level-dialog">
          <DialogHeader>
            <DialogTitle>{t('levels.deactivateTitle')}</DialogTitle>
            <DialogDescription>
              {t('levels.deactivateDescription', {
                count: confirm ? (classCounts[confirm.id] ?? 0) : 0,
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={() => confirm && setActive(confirm, false)}
              data-testid="deactivate-level-confirm"
            >
              {t('common.deactivate')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <InUseDialog
        open={inUse !== null}
        names={inUse ? [label(inUse, locale)] : []}
        pending={action.pending}
        onDeactivate={() => inUse && setActive(inUse, false)}
        onCancel={() => setInUse(null)}
      />
    </section>
  );
}
