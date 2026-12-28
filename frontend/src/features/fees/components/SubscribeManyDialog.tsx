'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FieldErrorText, FieldText } from '@/components/FieldText';
import { Notice } from '@/components/Notice';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from '@/components/ui/native-select';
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
        <Notice tone="destructive" role="alert" testId="many-refused" title={t('service.refused')}>
          <ul className="flex flex-col gap-1">
            {refused.map(({ student, code }) => (
              <li key={student.id}>
                <strong className="font-medium">
                  <bdi>{displayName(student, locale).text}</bdi>
                </strong>
                <FieldErrorText code={code} />
              </li>
            ))}
          </ul>
        </Notice>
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
        <Field>
          <FieldLabel htmlFor="many-group">{t('service.group')}</FieldLabel>
          <NativeSelect
            id="many-group"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            data-testid="many-group"
          >
            {(isCurrentYear || !levels[0]) && (
              <NativeSelectOption value="">{t('service.everyone')}</NativeSelectOption>
            )}
            {levels.map((l) => (
              <NativeSelectOptGroup key={l.level.id} label={label(l.level, locale)}>
                <NativeSelectOption value={`l:${l.level.id}`}>
                  {label(l.level, locale)}
                </NativeSelectOption>
                {l.classes.map((c) => (
                  <NativeSelectOption key={c.id} value={`c:${c.id}`}>
                    {`\u2066${c.name}\u2069`}
                  </NativeSelectOption>
                ))}
              </NativeSelectOptGroup>
            ))}
          </NativeSelect>
        </Field>
      </div>

      {list.status !== 'ready' ? (
        <p
          role={list.status === 'loading' ? 'status' : 'alert'}
          className="text-sm text-muted-foreground"
        >
          {list.status === 'loading'
            ? t('service.loading')
            : list.status === 'expired'
              ? t('service.expired')
              : t('service.listError')}
        </p>
      ) : students.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="many-empty">
          {query ? t('service.noMatch') : t('service.noCandidate')}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={toggleAll}
            data-testid="many-all"
          >
            {allTicked ? t('service.untickAll') : t('service.tickAll')}
          </Button>
          <ul
            aria-label={t('service.student')}
            data-testid="many-candidates"
            className="max-h-72 divide-y overflow-y-auto rounded-lg border"
          >
            {students.map((s) => (
              <li key={s.id}>
                <label className="relative flex min-h-10 items-center gap-3 px-3 py-2 text-sm has-data-checked:bg-accent max-md:min-h-11">
                  <Checkbox
                    name="many-candidate"
                    checked={picked.has(s.id)}
                    onCheckedChange={() => toggle(s)}
                    data-testid="many-candidate"
                  />
                  <PersonName names={s} context="table" className="min-w-0 flex-1 font-medium" />
                  {s.className && (
                    <bdi dir="ltr" className="text-muted-foreground">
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
        <p className="text-sm text-muted-foreground">{t('service.more')}</p>
      )}
      {picked.size >= MAX_CANDIDATES && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('service.max')}
        </p>
      )}
      {none && <FieldError data-testid="many-none">{t('service.pick')}</FieldError>}
    </FeeFormDialog>
  );
}
