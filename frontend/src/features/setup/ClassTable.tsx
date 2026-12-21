'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { deleteClass, updateClass } from './actions';
import { ActiveBadge } from './ActiveBadge';
import { label } from './catalog-label';
import { FieldErrorText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import { InUseDialog } from '@/components/InUseDialog';
import type { OfferedLevel, SchoolClass } from './types';
import { useSetupAction } from './use-setup-action';

type Row = { name: string; capacity: string };

/**
 * Saved classes (AC-7/AC-8, design §8.4): rename, capacity, activate/deactivate and delete in
 * place (`PATCH`/`DELETE` with `version`); a class in use is deactivated instead.
 */
export function ClassTable({
  tenantId,
  establishmentId,
  academicYearId,
  levels,
  classes,
  actions,
}: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  levels: OfferedLevel[];
  classes: SchoolClass[];
  actions: { update: typeof updateClass; remove: typeof deleteClass };
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const [edits, setEdits] = useState<Record<string, Row>>({});
  const [errorRow, setErrorRow] = useState<string | null>(null);
  const [inUse, setInUse] = useState<SchoolClass | null>(null);
  const action = useSetupAction();
  const ref = { tenantId, establishmentId, academicYearId };

  const rowOf = (c: SchoolClass): Row =>
    edits[c.id] ?? { name: c.name, capacity: c.capacity == null ? '' : String(c.capacity) };
  const dirty = (c: SchoolClass) => {
    const r = rowOf(c);
    return r.name !== c.name || r.capacity !== (c.capacity == null ? '' : String(c.capacity));
  };
  const edit = (c: SchoolClass, field: keyof Row, value: string) =>
    setEdits((e) => ({ ...e, [c.id]: { ...rowOf(c), [field]: value } }));
  const levelLabel = (id: string) => {
    const level = levels.find((l) => l.id === id);
    return level ? label(level, locale) : '';
  };
  const done = (id: string) => () =>
    setEdits((e) => {
      const next = { ...e };
      delete next[id];
      return next;
    });

  function save(c: SchoolClass) {
    const r = rowOf(c);
    setErrorRow(c.id);
    action.run(
      () =>
        actions.update({
          ...ref,
          schoolClassId: c.id,
          patch: { version: c.version, name: r.name, capacity: r.capacity },
        }),
      { onSuccess: done(c.id) },
    );
  }

  function setActive(c: SchoolClass, active: boolean) {
    setInUse(null);
    setErrorRow(c.id);
    action.run(() =>
      actions.update({ ...ref, schoolClassId: c.id, patch: { version: c.version, active } }),
    );
  }

  function remove(c: SchoolClass) {
    setErrorRow(c.id);
    action.run(() => actions.remove({ ...ref, schoolClassId: c.id, version: c.version }), {
      onFailure: (f) => {
        if (f.code === 'class.inUse') setInUse(c);
      },
    });
  }

  const err = (c: SchoolClass, field: string) =>
    errorRow === c.id ? action.failure?.fieldErrors?.[field] : undefined;

  if (classes.length === 0) return null;
  return (
    <section className="flex flex-col gap-3" data-testid="class-table">
      <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
        {t('classes.existingTitle', { count: classes.length })}
      </h2>
      <FormFeedback
        failure={action.failure?.code === 'class.inUse' ? null : action.failure}
        saved={action.saved}
        testId="class-table"
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('classes.level')}</TableHead>
            <TableHead>{t('classes.name')}</TableHead>
            <TableHead>{t('classes.capacity')}</TableHead>
            <TableHead>{t('common.status')}</TableHead>
            <TableHead>
              <span className="sr-only">{t('common.actions')}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {classes.map((c) => {
            const r = rowOf(c);
            return (
              <TableRow key={c.id} data-testid="class-row" data-name={c.name}>
                <TableCell className="text-gray-500">{levelLabel(c.offeredLevelId)}</TableCell>
                <TableCell className="min-w-36">
                  <Input
                    aria-label={t('classes.name')}
                    value={r.name}
                    onChange={(e) => edit(c, 'name', e.target.value)}
                    maxLength={30}
                    dir="ltr"
                    data-testid="class-name"
                  />
                  <FieldErrorText code={err(c, 'name')} testId="class-name-error" />
                </TableCell>
                <TableCell className="w-28">
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={200}
                    aria-label={t('classes.capacity')}
                    value={r.capacity}
                    onChange={(e) => edit(c, 'capacity', e.target.value)}
                    dir="ltr"
                  />
                  <FieldErrorText code={err(c, 'capacity')} />
                </TableCell>
                <TableCell>
                  <ActiveBadge active={c.active} />
                  {/* e.g. class.offeredLevelInvalid: its level is deactivated */}
                  <FieldErrorText code={err(c, 'active')} testId="class-active-error" />
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1.5">
                    {dirty(c) && (
                      <Button
                        size="xs"
                        onClick={() => save(c)}
                        disabled={action.pending}
                        data-testid="class-save"
                      >
                        {t('common.save')}
                      </Button>
                    )}
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => setActive(c, !c.active)}
                      disabled={action.pending}
                      data-testid="class-toggle"
                    >
                      {c.active ? t('common.deactivate') : t('common.activate')}
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => remove(c)}
                      disabled={action.pending}
                      data-testid="class-delete"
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
      <InUseDialog
        open={inUse !== null}
        names={inUse ? [inUse.name] : []}
        pending={action.pending}
        onDeactivate={() => inUse && setActive(inUse, false)}
        onCancel={() => setInUse(null)}
      />
    </section>
  );
}
