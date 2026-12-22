'use client';

import { PencilIcon, PlusIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { FieldErrorText, FieldText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import { InUseDialog } from '@/components/InUseDialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { createClasses, deleteClass, updateClass } from './actions';
import { ActiveBadge } from './ActiveBadge';
import { label } from './catalog-label';
import {
  CLASS_PATTERNS,
  DEFAULT_CLASS_PATTERN,
  generateClassNames,
  MAX_CLASSES_PER_LEVEL,
} from './class-names';
import type { OfferedLevel, SchoolClass } from './types';
import { useSetupAction } from './use-setup-action';

/** The create dialog: `single` adds one named class to a level, otherwise several at once. */
type Creating = { levelId: string; single: boolean };

/**
 * Settings "Classes" (AC-7, AC-8, AC-9): the classes grouped by level. Name, places, status and
 * deletion are in one dialog per class; a class in use is deactivated instead of deleted.
 */
export function ClassTable({
  tenantId,
  establishmentId,
  academicYearId,
  levels,
  classes,
  studentCounts = {},
  actions,
}: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  levels: OfferedLevel[];
  classes: SchoolClass[];
  /** Active students by class id (F-103 AC-14). */
  studentCounts?: Record<string, number>;
  actions: {
    create: typeof createClasses;
    update: typeof updateClass;
    remove: typeof deleteClass;
  };
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const [creating, setCreating] = useState<Creating | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const ref = { tenantId, establishmentId, academicYearId };
  const active = levels.filter((l) => l.active);
  const groups = levels
    .map((level) => ({ level, items: classes.filter((c) => c.offeredLevelId === level.id) }))
    .filter((g) => g.level.active || g.items.length > 0);
  const editing = classes.find((c) => c.id === editingId) ?? null;
  const done = () => {
    setCreating(null);
    setEditingId(null);
    setSaved(true);
  };

  return (
    <div className="flex flex-col gap-5" data-testid="class-table">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600 dark:text-gray-400" data-testid="class-count">
          {t('classes.total', { count: classes.filter((c) => c.active).length })}
        </p>
        {active.length > 0 && (
          <Button
            className="h-11 w-full sm:w-auto"
            onClick={() => setCreating({ levelId: active[0].id, single: false })}
            data-testid="classes-create-many"
          >
            <PlusIcon />
            {t('classes.createMany')}
          </Button>
        )}
      </div>
      <FormFeedback failure={null} saved={saved} testId="class-table" />
      {active.length === 0 && (
        <p className="text-sm text-gray-600 dark:text-gray-400" data-testid="classes-no-levels">
          {t('classes.noLevels')}
        </p>
      )}
      {groups.map(({ level, items }) => (
        <section
          key={level.id}
          data-testid={`class-group-${level.shortCode}`}
          className="flex flex-col gap-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex flex-wrap items-center gap-2 font-semibold text-gray-800 dark:text-white/90">
              {label(level, locale)}
              {!level.active && <ActiveBadge active={false} />}
            </h2>
            {level.active && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCreating({ levelId: level.id, single: true })}
                data-testid="class-add"
              >
                <PlusIcon />
                {t('classes.addOne')}
              </Button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="text-sm text-gray-600 dark:text-gray-400">{t('classes.none')}</p>
          ) : (
            <Table>
              <TableHeader className="bg-gray-50 dark:bg-white/3">
                <TableRow>
                  <TableHead>{t('classes.class')}</TableHead>
                  <TableHead>{t('classes.students')}</TableHead>
                  <TableHead>{t('classes.capacity')}</TableHead>
                  <TableHead>{t('common.status')}</TableHead>
                  <TableHead>
                    <span className="sr-only">{t('common.actions')}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((c) => (
                  <TableRow key={c.id} data-testid="class-row" data-name={c.name}>
                    <TableCell className="font-medium text-gray-800 dark:text-white/90">
                      <bdi dir="ltr">{c.name}</bdi>
                    </TableCell>
                    <TableCell className="tabular-nums" data-testid="class-students">
                      {studentCounts[c.id] ?? 0}
                    </TableCell>
                    <TableCell className="tabular-nums">{c.capacity ?? '—'}</TableCell>
                    <TableCell>
                      <ActiveBadge active={c.active} />
                    </TableCell>
                    <TableCell className="text-end">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingId(c.id)}
                        aria-label={`${t('common.edit')} ${c.name}`}
                        data-testid="class-edit"
                      >
                        <PencilIcon />
                        {t('common.edit')}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      ))}

      {creating && (
        <CreateClassesDialog
          key={`${creating.levelId}-${creating.single}`}
          {...ref}
          creating={creating}
          levels={active}
          classes={classes}
          action={actions.create}
          onClose={() => setCreating(null)}
          onDone={done}
        />
      )}
      {editing && (
        <EditClassDialog
          key={editing.id}
          {...ref}
          schoolClass={editing}
          actions={actions}
          onClose={() => setEditingId(null)}
          onDone={done}
        />
      )}
    </div>
  );
}

type YearRef = { tenantId: string; establishmentId: string; academicYearId: string };

function CreateClassesDialog({
  creating,
  levels,
  classes,
  action,
  onClose,
  onDone,
  ...ref
}: YearRef & {
  creating: Creating;
  levels: OfferedLevel[];
  classes: SchoolClass[];
  action: typeof createClasses;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const { single } = creating;
  const [levelId, setLevelId] = useState(creating.levelId);
  const [count, setCount] = useState('1');
  const [pattern, setPattern] = useState<string>(DEFAULT_CLASS_PATTERN);
  const [capacity, setCapacity] = useState('');
  /** `null`: the proposed name. */
  const [typedName, setTypedName] = useState<string | null>(null);
  const { pending, failure, run } = useSetupAction();
  const level = levels.find((l) => l.id === levelId) ?? levels[0];
  const start = classes.filter((c) => c.offeredLevelId === level.id).length + 1;
  const result = generateClassNames(
    pattern,
    level.shortCode,
    single ? 1 : Number(count || '0'),
    start,
  );
  const proposed = result.ok ? result.names : [];
  const names = single ? [typedName ?? proposed[0] ?? ''] : proposed;
  const sample = (p: string) => {
    const r = generateClassNames(p, level.shortCode, 2, start);
    // Isolated left to right: an option takes no markup.
    return r.ok ? `\u2066${r.names.join(', ')}…\u2069` : p;
  };
  const errors = failure?.fieldErrors ?? {};
  const nameError = Object.entries(errors).find(([k]) => k.endsWith('.name'))?.[1];
  const capacityError = Object.entries(errors).find(([k]) => k.endsWith('.capacity'))?.[1];

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!result.ok || names.length === 0) return;
    const rows = names.map((name) => ({ offeredLevelId: level.id, name, capacity }));
    run(() => action({ ...ref, mode: 'settings', rows }), { onSuccess: onDone });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t('common.cancel')} data-testid="create-classes-dialog">
        <DialogHeader>
          <DialogTitle>{single ? t('classes.addOne') : t('classes.createMany')}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <FormFeedback failure={failure} testId="create-classes" />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="create-level">{t('classes.level')}</Label>
            <NativeSelect
              id="create-level"
              value={level.id}
              onChange={(e) => {
                setLevelId(e.target.value);
                setTypedName(null);
              }}
              data-testid="create-level"
            >
              {levels.map((l) => (
                <option key={l.id} value={l.id}>
                  {label(l, locale)}
                </option>
              ))}
            </NativeSelect>
          </div>
          {single ? (
            <FieldText
              id="create-name"
              label={t('classes.name')}
              value={names[0]}
              onValueChange={setTypedName}
              error={nameError}
              maxLength={30}
              dir="ltr"
              required
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <FieldText
                id="create-count"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_CLASSES_PER_LEVEL}
                label={t('classes.count')}
                value={count}
                onValueChange={setCount}
                error={result.ok ? undefined : `class.${result.error}`}
                dir="ltr"
                required
              />
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="create-pattern">{t('classes.names')}</Label>
                <NativeSelect
                  id="create-pattern"
                  value={pattern}
                  onChange={(e) => setPattern(e.target.value)}
                >
                  {CLASS_PATTERNS.map((p) => (
                    <option key={p} value={p}>
                      {sample(p)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
          )}
          <FieldText
            id="create-capacity"
            type="number"
            inputMode="numeric"
            min={1}
            max={200}
            label={t('classes.places')}
            value={capacity}
            onValueChange={setCapacity}
            error={capacityError}
            dir="ltr"
            optional
          />
          {!single && names.length > 0 && (
            <div className="flex flex-col gap-1.5" data-testid="create-preview">
              <span className="text-sm font-medium text-gray-800 dark:text-white/90">
                {t('classes.toCreate', { count: names.length })}
              </span>
              <ul className="flex flex-wrap gap-1.5">
                {names.map((name) => (
                  <li
                    key={name}
                    className="rounded-lg bg-brand-50 px-2.5 py-1 text-sm font-medium text-brand-600 dark:bg-brand-500/12 dark:text-brand-400"
                  >
                    <bdi dir="ltr">{name}</bdi>
                  </li>
                ))}
              </ul>
              <FieldErrorText code={nameError} testId="create-name-error" />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={pending || !result.ok || names.length === 0}
              data-testid="create-classes-submit"
            >
              {pending ? t('common.saving') : t('classes.createButton', { count: names.length })}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditClassDialog({
  schoolClass,
  actions,
  onClose,
  onDone,
  ...ref
}: YearRef & {
  schoolClass: SchoolClass;
  actions: { update: typeof updateClass; remove: typeof deleteClass };
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('setup');
  const [name, setName] = useState(schoolClass.name);
  const [capacity, setCapacity] = useState(
    schoolClass.capacity == null ? '' : String(schoolClass.capacity),
  );
  const [inUse, setInUse] = useState(false);
  const { pending, failure, run } = useSetupAction();
  const err = failure?.fieldErrors;
  const target = { ...ref, schoolClassId: schoolClass.id };

  function update(patch: Record<string, unknown>) {
    setInUse(false);
    run(() => actions.update({ ...target, patch: { version: schoolClass.version, ...patch } }), {
      onSuccess: onDone,
    });
  }

  function remove() {
    run(() => actions.remove({ ...target, version: schoolClass.version }), {
      onSuccess: onDone,
      onFailure: (f) => setInUse(f.code === 'class.inUse'),
    });
  }

  if (inUse) {
    return (
      <InUseDialog
        open
        names={[schoolClass.name]}
        pending={pending}
        onDeactivate={() => update({ active: false })}
        onCancel={onClose}
      />
    );
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t('common.cancel')} data-testid="edit-class-dialog">
        <DialogHeader>
          <DialogTitle>{t('classes.editTitle', { name: schoolClass.name })}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            update({ name, capacity });
          }}
        >
          <FormFeedback failure={failure} testId="edit-class" />
          <FieldText
            id="class-name"
            label={t('classes.name')}
            value={name}
            onValueChange={setName}
            error={err?.name}
            maxLength={30}
            dir="ltr"
            required
          />
          <FieldText
            id="class-capacity"
            type="number"
            inputMode="numeric"
            min={1}
            max={200}
            label={t('classes.places')}
            value={capacity}
            onValueChange={setCapacity}
            error={err?.capacity}
            dir="ltr"
            optional
          />
          {/* e.g. class.offeredLevelInvalid: its level is deactivated */}
          <FieldErrorText code={err?.active} testId="class-active-error" />
          <div className="flex flex-wrap gap-2 border-t border-gray-200 pt-4 dark:border-gray-800">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => update({ active: !schoolClass.active })}
              data-testid="class-toggle"
            >
              {schoolClass.active ? t('common.deactivate') : t('common.activate')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={remove}
              data-testid="class-delete"
            >
              {t('common.delete')}
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={pending} data-testid="class-save">
              {pending ? t('common.saving') : t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
