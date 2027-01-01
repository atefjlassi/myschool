'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState, useTransition } from 'react';
import {
  SHEET_CONTENT,
  SHEET_FOOTER,
  TALL_BODY,
  TALL_CONTENT,
  TALL_FOOTER,
  TALL_FORM,
  TALL_HEADER,
} from '@/components/bottom-sheet';
import { ChoiceLabel } from '@/components/ChoiceLabel';
import { Notice } from '@/components/Notice';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { LevelDisc } from '@/features/enrollment/components/LevelDisc';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { label } from '@/features/setup/catalog-label';
import type { ActionFailure } from '@/features/setup/types';
import type { fillUsualSubjects } from '../actions';
import { showCoefficient } from '../coefficient';
import { subjectName } from '../names';
import type { UsualSubjects, YearPath } from '../types';

/** AC-2, AC-3, AC-9: the usual subjects of the empty levels, read before they are copied. */
export function FillDialog({
  tenantId,
  path,
  usual,
  first,
  fill,
  onDone,
  onClose,
}: {
  tenantId: string;
  path: YearPath;
  usual: readonly UsualSubjects[];
  /** Only this level is ticked, when the window was opened from it. */
  first: string | null;
  fill: typeof fillUsualSubjects;
  onDone: (n: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations('subjects');
  const locale = useLocale();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(first ? [first] : usual.map((u) => u.level.id)),
  );
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  // The level asked for comes first.
  const levels = [...usual].sort(
    (a, b) => Number(b.level.id === first) - Number(a.level.id === first),
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || chosen.size === 0) return;
    startTransition(async () => {
      const result = await fill(tenantId, path, [...chosen]);
      if (result.ok) onDone(chosen.size);
      else setFailure(result);
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t('close')}
        className={`${SHEET_CONTENT} ${TALL_CONTENT} sm:max-w-xl`}
        data-testid="fill-dialog"
      >
        <DialogHeader className={TALL_HEADER}>
          <DialogTitle className="text-lg leading-snug font-semibold">
            {t('fill.title')}
          </DialogTitle>
          <DialogDescription>{t('fill.onlyEmpty')}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={submit} className={TALL_FORM}>
          <div className={TALL_BODY}>
            <div className="flex flex-col gap-3">
              {levels.map(({ level, checked, coefficientTotal, subjects }) => {
                const on = chosen.has(level.id);
                return (
                  <div key={level.id} className="flex flex-col" data-testid="fill-level">
                    <ChoiceLabel className="py-2.5">
                      <Checkbox
                        name="offeredLevelIds"
                        value={level.id}
                        checked={on}
                        onCheckedChange={(yes) =>
                          setChosen((before) => {
                            const after = new Set(before);
                            if (yes) after.add(level.id);
                            else after.delete(level.id);
                            return after;
                          })
                        }
                      />
                      <LevelDisc level={level.shortCode}>{level.shortCode}</LevelDisc>
                      <span className="flex min-w-0 flex-col">
                        <span className="font-semibold">{label(level, locale)}</span>
                        <span className="text-muted-foreground">
                          {checked
                            ? t('fill.checked', {
                                n: subjects.length,
                                total: showCoefficient(coefficientTotal),
                              })
                            : t('fill.unchecked', { n: subjects.length })}
                        </span>
                      </span>
                    </ChoiceLabel>
                    {on && (
                      <ul
                        className="mx-3 grid gap-x-7 gap-y-1 rounded-b-lg border-x border-b px-3 py-2.5 sm:grid-cols-2"
                        data-testid="fill-preview"
                      >
                        {subjects.map((s) => (
                          <li key={s.names.nameFr} className="flex justify-between gap-2">
                            <span>{subjectName(s.names, locale)}</span>
                            {s.coefficient && (
                              <bdi dir="ltr" className="font-semibold tabular-nums">
                                {showCoefficient(s.coefficient)}
                              </bdi>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
            <Notice tone="warning" role="note">
              {t('fill.toCheck')}
            </Notice>
            <ActionErrorMessage code={failure?.code} trigger={failure} testId="fill-error" />
          </div>
          <DialogFooter className={`${SHEET_FOOTER} ${TALL_FOOTER}`}>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={pending || chosen.size === 0} data-testid="fill-submit">
              {pending ? t('saving') : t('fill.submit', { n: chosen.size })}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
