'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { Button } from '@/components/ui/button';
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
import { Confirm } from '@/features/staff/components/StopDialog';
import type { subjectTeachers } from '../actions';
import { showCoefficient } from '../coefficient';
import type { Difference, Row } from '../level-form';
import { subjectName } from '../names';
import type { LevelPath, SubjectTeacher } from '../types';

/** AC-11: the teachers who lose the subject when the level is saved. */
export function WithdrawDialog({
  tenantId,
  path,
  row,
  levelLabel,
  teachersOf,
  onConfirm,
  onClose,
}: {
  tenantId: string;
  path: LevelPath;
  row: Row & { id: string };
  levelLabel: string;
  teachersOf: typeof subjectTeachers;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('subjects');
  const locale = useLocale();
  const [teachers, setTeachers] = useState<SubjectTeacher[] | 'failed' | null>(null);
  const asked = useRef({ tenantId, path, id: row.id, teachersOf });
  useEffect(() => {
    let live = true;
    const { teachersOf: load, ...q } = asked.current;
    void load(q.tenantId, q.path, q.id).then((result) => {
      if (live) setTeachers(result.ok ? result.data : 'failed');
    });
    return () => {
      live = false;
    };
  }, []);
  const name = subjectName(row.names, locale);
  return (
    <Confirm
      title={t('withdraw.title', { name, level: levelLabel })}
      confirm={t('withdraw.confirm')}
      pending={teachers === null}
      onConfirm={onConfirm}
      onClose={onClose}
      testId="withdraw-dialog"
    >
      <p>{t('withdraw.who', { n: row.teachers })}</p>
      {teachers === null ? (
        <p className="text-muted-foreground">{t('withdraw.loading')}</p>
      ) : (
        teachers !== 'failed' && (
          <ul className="list-disc ps-5" data-testid="withdraw-teachers">
            {teachers.map((teacher) => (
              <li key={teacher.userId}>
                <bdi className="font-semibold">
                  {teacher.displayName || teacher.email || t('noName')}
                </bdi>{' '}
                (<bdi dir="ltr">{teacher.classNames.join(', ')}</bdi>)
              </li>
            ))}
          </ul>
        )
      )}
      <p>{t('withdraw.effect')}</p>
    </Confirm>
  );
}

/** AC-10: somebody else saved this level. Nothing typed is lost before the answer. */
export function ConflictDialog({
  differences,
  onKeepSaved,
  onKeepMine,
}: {
  differences: readonly Difference[];
  onKeepSaved: () => void;
  onKeepMine: () => void;
}) {
  const t = useTranslations('subjects');
  const locale = useLocale();
  const mine = useRef<HTMLButtonElement>(null);
  const shown = (value: Difference['saved'] | Difference['mine']) => {
    if (!value) return t('conflict.absent');
    if (!value.counted) return t('table.notCounted');
    return value.coefficient ? (
      <bdi dir="ltr">{showCoefficient(value.coefficient)}</bdi>
    ) : (
      t('table.missing')
    );
  };
  return (
    // Closing without an answer keeps what is typed.
    <Dialog open onOpenChange={(open) => !open && onKeepMine()}>
      <DialogContent
        closeLabel={t('conflict.mine')}
        className={`${SHEET_CONTENT} sm:max-w-lg`}
        initialFocus={mine}
        data-testid="conflict-dialog"
      >
        <DialogHeader>
          <DialogTitle className="text-lg leading-snug font-semibold">
            {t('conflict.title')}
          </DialogTitle>
          <DialogDescription>{t('conflict.text')}</DialogDescription>
        </DialogHeader>
        {differences.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('table.subject')}</TableHead>
                <TableHead>{t('conflict.saved')}</TableHead>
                <TableHead>{t('conflict.typed')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {differences.map((d) => (
                <TableRow key={d.subjectId} data-testid="conflict-row">
                  <TableCell>{subjectName(d.names, locale)}</TableCell>
                  <TableCell>{shown(d.saved)}</TableCell>
                  <TableCell className="font-semibold">{shown(d.mine)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <p className="text-muted-foreground">{t('conflict.nothingLost')}</p>
        <DialogFooter className={SHEET_FOOTER}>
          <Button variant="outline" onClick={onKeepSaved} data-testid="conflict-saved">
            {t('conflict.keepSaved')}
          </Button>
          <Button ref={mine} onClick={onKeepMine} data-testid="conflict-mine">
            {t('conflict.mine')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
