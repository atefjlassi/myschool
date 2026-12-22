'use client';

import { SearchIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { FieldSelect } from '@/components/FieldSelect';
import { FieldText } from '@/components/FieldText';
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
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { label } from '@/features/setup/catalog-label';
import { PersonName } from '@/features/students/components/bits';
import { useStudentAction } from '@/features/students/use-student-action';
import { useRouter } from '@/i18n/navigation';
import { formatPlainDate, todayInTunis } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { addStudentsToClass } from '../actions';
import { placesOf } from '../places';
import {
  type Candidate,
  type CandidateKind,
  type CandidatePage,
  type ClassOverviewLevel,
  MAX_CANDIDATES,
} from '../types';
import { useBff } from '../use-bff';
import { CapacityWarning, isOverCapacity, useClassLabel } from './PlacementFields';

const KINDS: CandidateKind[] = ['WITHOUT_CLASS', 'NOT_ENROLLED'];

/**
 * Puts several students in a class (F-103 AC-6, AC-16). From a class: the students of its level
 * without a class, then those not enrolled this year. From the classes page ("Les placer"): the
 * students without a class of a level, and the class to choose.
 */
export function AddStudentsDialog({
  tenantId,
  establishmentId,
  academicYearId,
  yearStart,
  level,
  fixedClassId,
  action: add,
  onClose,
  onDone,
}: {
  tenantId: string;
  establishmentId: string;
  academicYearId: string;
  yearStart: string;
  level: ClassOverviewLevel;
  /** The class of the page; without it the user chooses one. */
  fixedClassId?: string;
  action: typeof addStudentsToClass;
  onClose: () => void;
  onDone: (added: number) => void;
}) {
  const t = useTranslations('enrollment');
  const locale = useLocale();
  const router = useRouter();
  const classLabel = useClassLabel();
  const [kind, setKind] = useState<CandidateKind>('WITHOUT_CLASS');
  const [q, setQ] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [classId, setClassId] = useState(fixedClassId ?? '');
  /** Kept with their names: a search must not lose the students already ticked. */
  const [picked, setPicked] = useState<Map<string, Candidate>>(new Map());
  const [fromDate, setFromDate] = useState(todayInTunis);
  const [missing, setMissing] = useState<'class' | 'students' | null>(null);
  const action = useStudentAction();
  const query = q.trim().length >= 2 ? q.trim() : '';
  const base = { establishmentId, academicYearId, offeredLevelId: level.level.id, locale };
  const options = { delay: query ? 300 : 0, reloadKey };
  const path = '/bff/class-candidates';
  const withoutClass = useBff<CandidatePage>(
    path,
    { ...base, kind: 'WITHOUT_CLASS', q: query },
    options,
  );
  const notEnrolled = useBff<CandidatePage>(
    path,
    fixedClassId ? { ...base, kind: 'NOT_ENROLLED', q: query } : null,
    options,
  );
  const list = kind === 'WITHOUT_CLASS' ? withoutClass : notEnrolled;
  const schoolClass = level.classes.find((c) => c.id === classId);
  const n = picked.size;
  const over = n > 0 && isOverCapacity([level], level.level.id, classId, n);
  const notStarted = yearStart > todayInTunis();
  const errors = action.failure?.fieldErrors ?? {};
  const lostCandidate = Object.keys(errors).some((k) => k.startsWith('studentIds'));

  function toggle(s: Candidate) {
    setMissing(null);
    setPicked((m) => {
      const next = new Map(m);
      if (!next.delete(s.id) && next.size < MAX_CANDIDATES) next.set(s.id, s);
      return next;
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!classId) return setMissing('class');
    if (n === 0) return setMissing('students');
    action.run(
      () =>
        add({
          tenantId,
          establishmentId,
          academicYearId,
          schoolClassId: classId,
          studentIds: [...picked.keys()],
          fromDate: notStarted ? undefined : fromDate,
          confirmOverCapacity: over,
        }),
      {
        onSuccess: () => onDone(n),
        onFailure: (f) => {
          // Someone placed one of them meanwhile: choose again from the present list.
          if (Object.keys(f.fieldErrors ?? {}).some((k) => k.startsWith('studentIds'))) {
            setPicked(new Map());
            setReloadKey((k) => k + 1);
          }
          // Someone took the last places: the page gives the present numbers, hence the warning.
          if (f.code === 'class.overCapacity') router.refresh();
        },
      },
    );
  }

  const after = schoolClass && placesOf(schoolClass, n);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t('close')}
        className={cn('max-h-[90dvh] overflow-y-auto sm:max-w-xl', SHEET_CONTENT)}
        data-testid="add-students-dialog"
      >
        <DialogHeader>
          <DialogTitle>
            {fixedClassId && schoolClass
              ? t('add.title', { class: `\u2066${schoolClass.name}\u2069` })
              : t('add.placeTitle')}
          </DialogTitle>
          <DialogDescription>
            {label(level.level, locale)}
            {fixedClassId && schoolClass && (
              <>
                {' · '}
                {typeof schoolClass.capacity === 'number'
                  ? t('add.size', { n: schoolClass.studentCount, max: schoolClass.capacity })
                  : t('studentCount', { n: schoolClass.studentCount })}
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        <form noValidate className="flex flex-col gap-4" onSubmit={submit}>
          {action.failure?.code && action.failure.code !== 'class.overCapacity' && (
            <ActionErrorMessage code={action.failure.code} testId="add-students-error" />
          )}
          {lostCandidate && (
            <p role="alert" className="text-sm text-red-600" data-testid="add-students-changed">
              {t('add.changed')}
            </p>
          )}
          {!fixedClassId && (
            <FieldSelect
              id="add-class"
              label={t('add.inClass')}
              required
              value={classId}
              onValueChange={(v) => {
                setClassId(v);
                setMissing(null);
              }}
              placeholder={t('fields.choose')}
              options={level.classes.map((c) => ({ value: c.id, label: classLabel(c) }))}
              error={missing === 'class' ? 'validation.required' : errors.schoolClassId}
              data-testid="add-class"
            />
          )}
          {fixedClassId && (
            <div
              role="group"
              aria-label={t('add.which')}
              className="flex gap-1 border-b border-gray-200 dark:border-gray-800"
            >
              {KINDS.map((k) => {
                const total = (k === 'WITHOUT_CLASS' ? withoutClass : notEnrolled).data?.total;
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={kind === k}
                    onClick={() => setKind(k)}
                    data-testid={`add-tab-${k}`}
                    className={cn(
                      '-mb-px inline-flex min-h-11 items-center gap-1.5 border-b-2 px-2.5 text-sm font-medium outline-none focus-visible:shadow-focus-ring',
                      kind === k
                        ? 'border-brand-500 text-brand-600 dark:text-brand-400'
                        : 'border-transparent text-gray-600 dark:text-gray-400',
                    )}
                  >
                    {k === 'WITHOUT_CLASS' ? t('withoutClass') : t('notEnrolledYear')}
                    {total !== undefined && (
                      <span className="rounded-md bg-gray-100 px-1.5 text-xs leading-5 text-gray-700 tabular-nums dark:bg-white/10 dark:text-gray-300">
                        {total}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          <div className="relative">
            <SearchIcon
              aria-hidden
              className="pointer-events-none absolute inset-s-3 top-1/2 size-4 -translate-y-1/2 text-gray-400"
            />
            <Input
              type="search"
              dir="auto"
              autoComplete="off"
              aria-label={t('add.search')}
              placeholder={t('add.search')}
              className="ps-9"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              data-testid="add-search"
            />
          </div>
          <CandidateChoices list={list} picked={picked} onToggle={toggle} filtered={!!query} />
          {missing === 'students' && (
            <p role="alert" className="text-sm text-red-600" data-testid="add-none">
              {t('add.none')}
            </p>
          )}
          {notStarted ? (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {t('fields.fromStart', { date: formatPlainDate(yearStart, locale) })}
            </p>
          ) : (
            <FieldText
              id="add-date"
              type="date"
              dir="ltr"
              className="text-start"
              label={t('fields.fromDate')}
              min={yearStart}
              max={todayInTunis()}
              value={fromDate}
              onValueChange={setFromDate}
              error={errors.fromDate}
              data-testid="add-date"
            />
          )}
          {n > 0 && classId && <CapacityWarning level={level} classId={classId} added={n} />}
          {n > 0 && schoolClass && !over && (
            <p
              role="status"
              className="text-sm text-gray-600 dark:text-gray-400"
              data-testid="add-after"
            >
              {t('add.after', { n: schoolClass.studentCount + n })}
              {after?.kind === 'free' && ` · ${t('places.free', { n: after.n })}`}
              {after?.kind === 'full' && ` · ${t('places.full')}`}
            </p>
          )}
          <DialogFooter className={SHEET_FOOTER}>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('dismiss')}
            </Button>
            <Button type="submit" disabled={action.pending} data-testid="add-save">
              {action.pending
                ? t('saving')
                : over
                  ? t('add.confirmOver', { n })
                  : fixedClassId
                    ? t('add.confirm', { n })
                    : t('add.placeConfirm', { n })}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CandidateChoices({
  list,
  picked,
  onToggle,
  filtered,
}: {
  list: ReturnType<typeof useBff<CandidatePage>>;
  picked: Map<string, Candidate>;
  onToggle: (s: Candidate) => void;
  filtered: boolean;
}) {
  const t = useTranslations('enrollment');
  if (list.status !== 'ready') {
    return (
      <p
        role={list.status === 'loading' ? 'status' : 'alert'}
        className="text-sm text-gray-600 dark:text-gray-400"
      >
        {list.status === 'loading'
          ? t('loading')
          : list.status === 'expired'
            ? t('sessionExpired')
            : t('loadError')}
      </p>
    );
  }
  const { students, total } = list.data;
  if (students.length === 0) {
    return (
      <p className="text-sm text-gray-600 dark:text-gray-400" data-testid="add-empty">
        {filtered ? t('add.noMatch') : t('add.empty')}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <ul
        aria-label={t('add.students')}
        className="max-h-72 divide-y divide-gray-200 overflow-y-auto rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800"
        data-testid="add-candidates"
      >
        {students.map((s) => (
          <li key={s.id}>
            <label className="flex min-h-13 items-center gap-3 px-3.5 py-2 text-sm">
              <input
                type="checkbox"
                className="size-4.5 shrink-0"
                checked={picked.has(s.id)}
                onChange={() => onToggle(s)}
                data-testid="add-candidate"
              />
              <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
                <PersonName names={s} withOther context="table" className="font-medium" />
                <span className="text-gray-600 dark:text-gray-400">
                  {[
                    typeof s.age === 'number' && t('age', { n: s.age }),
                    s.gender && t(`gender.${s.gender}`),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {total > students.length && (
        <p className="text-sm text-gray-600 dark:text-gray-400" data-testid="add-more">
          {t('add.more', { shown: students.length, total })}
        </p>
      )}
    </div>
  );
}
