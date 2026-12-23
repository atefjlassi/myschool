'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FieldErrorText, FieldText } from '@/components/FieldText';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import {
  type Candidate,
  type CandidatePage,
  type ClassOverviewLevel,
  MAX_CANDIDATES,
} from '@/features/enrollment/types';
import { useBff } from '@/features/enrollment/use-bff';
import { label } from '@/features/setup/catalog-label';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { PersonName } from '@/features/students/components/bits';
import { displayName } from '@/features/students/names';
import { todayInTunis } from '@/lib/dates';
import { addMonths, between, overlaps, pickMonth } from '../student';
import type { subscribe } from '../student-actions';
import type { ServiceRef, Subscription } from '../types';
import { feeName, MonthSelect } from './bits';
import { FeeFormDialog } from './effect';

/**
 * "Ajouter des élèves" (AC-22): up to 100 students at once, all or none, by name, level or class.
 * Students already subscribed in these months are not offered.
 */
export function SubscribeManyDialog({
  tenantId,
  planRef,
  service,
  levels,
  months,
  isCurrentYear,
  canManage,
  subscriptions,
  action,
  onClose,
  onDone,
}: {
  tenantId: string;
  planRef: { establishmentId: string; academicYearId: string };
  service: ServiceRef;
  levels: ClassOverviewLevel[];
  months: string[];
  /** The list of every student exists for the current year only. */
  isCurrentYear: boolean;
  /** OWNER and DIRECTOR may start in a past month. */
  canManage: boolean;
  subscriptions: Subscription[];
  action: typeof subscribe;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const now = todayInTunis().slice(0, 7);
  const starts = canManage ? months : between(months, now);
  const last = months.at(-1)!;
  const [from, setFrom] = useState(() => pickMonth(starts, addMonths(now, 1)));
  const [until, setUntil] = useState(last);
  const [q, setQ] = useState('');
  /** `l:` + level or `c:` + class; empty = everyone. */
  const [group, setGroup] = useState(isCurrentYear || !levels[0] ? '' : `l:${levels[0].level.id}`);
  /** Kept with their names: a search must not lose the students already ticked. */
  const [picked, setPicked] = useState<ReadonlyMap<string, Candidate>>(new Map());
  const [none, setNone] = useState(false);
  /** The students sent, in order: the API names them by position. */
  const [sent, setSent] = useState<Candidate[]>([]);
  const { pending, failure, run, setFailure } = useSetupAction();
  const to = until < from ? from : until;
  const query = q.trim().length >= 2 ? q.trim() : '';
  const list = useBff<CandidatePage>(
    '/bff/service-candidates',
    {
      ...planRef,
      locale,
      q: query,
      ...(group.startsWith('l:') ? { offeredLevelId: group.slice(2) } : {}),
      ...(group.startsWith('c:') ? { schoolClassId: group.slice(2) } : {}),
    },
    { delay: query ? 300 : 0 },
  );
  const taken = new Set(
    subscriptions
      .filter((s) => overlaps({ from: s.fromMonth, to: s.toMonth }, { from, to }))
      .map((s) => s.student.id),
  );
  const students = (list.data?.students ?? []).filter((s) => !taken.has(s.id));
  const chosen = [...picked.values()].filter((s) => !taken.has(s.id));
  const n = chosen.length;
  const allTicked = students.length > 0 && students.every((s) => picked.has(s.id));

  function change(update: (next: Map<string, Candidate>) => void) {
    setNone(false);
    setFailure(null);
    setPicked((m) => {
      const next = new Map(m);
      update(next);
      return next;
    });
  }
  const toggle = (s: Candidate) =>
    change((m) => {
      if (!m.delete(s.id) && m.size < MAX_CANDIDATES) m.set(s.id, s);
    });
  const toggleAll = () =>
    change((m) => {
      for (const s of students) {
        if (allTicked) m.delete(s.id);
        else if (m.size < MAX_CANDIDATES) m.set(s.id, s);
      }
    });

  function submit() {
    if (n === 0) return setNone(true);
    setSent(chosen);
    run(
      () =>
        action({
          tenantId,
          ...planRef,
          schoolServiceId: service.id,
          studentIds: chosen.map((s) => s.id),
          fromMonth: from,
          toMonth: to === last ? null : to,
        }),
      { onSuccess: onDone },
    );
  }

  const refused = Object.entries(failure?.fieldErrors ?? {}).flatMap(([field, code]) => {
    const i = /^studentIds\[(\d+)]$/.exec(field)?.[1];
    return i !== undefined && sent[Number(i)] ? [{ student: sent[Number(i)], code }] : [];
  });

  return (
    <FeeFormDialog
      testId="subscribe-many"
      title={t('service.addManyTitle', { name: feeName(service, locale) })}
      confirmLabel={t('service.confirm', { n })}
      pending={pending}
      dirty={n > 0}
      // The students in question are listed below, with the reason of each one.
      failure={refused.length > 0 ? null : failure}
      onClose={onClose}
      onSubmit={submit}
    >
      {refused.length > 0 && (
        <div
          role="alert"
          data-testid="many-refused"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400"
        >
          <p>{t('service.refused')}</p>
          <ul className="mt-1 flex flex-col gap-1">
            {refused.map(({ student, code }) => (
              <li key={student.id}>
                <strong className="font-semibold">
                  <bdi>{displayName(student, locale).text}</bdi>
                </strong>
                <FieldErrorText code={code} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <MonthSelect
          id="many-from"
          label={t('fromMonth')}
          value={from}
          months={starts}
          onChange={setFrom}
        />
        <MonthSelect
          id="many-to"
          label={t('toMonth')}
          value={to}
          months={between(months, from)}
          onChange={setUntil}
        />
        <FieldText
          id="many-search"
          type="search"
          dir="auto"
          autoComplete="off"
          label={t('service.search')}
          value={q}
          onValueChange={setQ}
          data-testid="many-search"
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="many-group">{t('service.group')}</Label>
          <NativeSelect
            id="many-group"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            data-testid="many-group"
          >
            {(isCurrentYear || !levels[0]) && <option value="">{t('service.everyone')}</option>}
            {levels.map((l) => (
              <optgroup key={l.level.id} label={label(l.level, locale)}>
                <option value={`l:${l.level.id}`}>{label(l.level, locale)}</option>
                {l.classes.map((c) => (
                  <option key={c.id} value={`c:${c.id}`}>
                    {`\u2066${c.name}\u2069`}
                  </option>
                ))}
              </optgroup>
            ))}
          </NativeSelect>
        </div>
      </div>

      {list.status !== 'ready' ? (
        <p
          role={list.status === 'loading' ? 'status' : 'alert'}
          className="text-sm text-gray-600 dark:text-gray-400"
        >
          {list.status === 'loading'
            ? t('service.loading')
            : list.status === 'expired'
              ? t('service.expired')
              : t('service.listError')}
        </p>
      ) : students.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400" data-testid="many-empty">
          {query ? t('service.noMatch') : t('service.noCandidate')}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start text-brand-600 max-md:h-11 dark:text-brand-400"
            onClick={toggleAll}
            data-testid="many-all"
          >
            {allTicked ? t('service.untickAll') : t('service.tickAll')}
          </Button>
          <ul
            aria-label={t('service.student')}
            data-testid="many-candidates"
            className="max-h-72 divide-y divide-gray-200 overflow-y-auto rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800"
          >
            {students.map((s) => (
              <li key={s.id}>
                <label className="flex min-h-12 items-center gap-3 px-3.5 py-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4.5 shrink-0"
                    checked={picked.has(s.id)}
                    onChange={() => toggle(s)}
                    data-testid="many-candidate"
                  />
                  <PersonName names={s} context="table" className="min-w-0 flex-1 font-medium" />
                  {s.className && (
                    <bdi dir="ltr" className="text-gray-600 dark:text-gray-400">
                      {s.className}
                    </bdi>
                  )}
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
      {list.data && list.data.total > MAX_CANDIDATES && (
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('service.more')}</p>
      )}
      {picked.size >= MAX_CANDIDATES && (
        <p role="status" className="text-sm text-gray-600 dark:text-gray-400">
          {t('service.max')}
        </p>
      )}
      {none && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400" data-testid="many-none">
          {t('service.pick')}
        </p>
      )}
    </FeeFormDialog>
  );
}
