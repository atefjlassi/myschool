'use client';

import { BanIcon, PencilIcon, PlusIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { type Fact, Facts } from '@/components/Facts';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { PageTitle } from '@/components/PageTitle';
import { RecordHeader } from '@/components/RecordHeader';
import { ResultToast } from '@/components/ResultToast';
import { Section } from '@/components/Section';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import type { teacherClassNames } from '@/features/teaching/actions';
import { formatDay } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { addAccess, changeAccess, removeAccess, stopStaff } from '../actions';
import type { StaffAccess, StaffMember, StaffScope } from '../types';
import { AccessDialog } from './AccessDialog';
import { AccessLine, AccessLines, Email, shownName } from './bits';
import { RemoveDialog, StopDialog } from './StopDialog';

export type StaffMemberActions = {
  add: typeof addAccess;
  change: typeof changeAccess;
  remove: typeof removeAccess;
  stop: typeof stopStaff;
  classesOf: typeof teacherClassNames;
};

type Window =
  | { kind: 'add' }
  | { kind: 'change'; access: StaffAccess }
  | { kind: 'remove'; access: StaffAccess }
  | { kind: 'stop' };

/** One person: their accesses, and for an owner the Historique (F-107 AC-20 to AC-27, AC-30). */
export function StaffMemberView({
  tenantId,
  member,
  scope,
  actions,
  classes,
  history,
}: {
  tenantId: string;
  member: StaffMember;
  scope: StaffScope;
  actions: StaffMemberActions;
  /** The classes of a teacher (F-111). */
  classes?: ReactNode;
  /** Owners only. */
  history?: ReactNode;
}) {
  const t = useTranslations('staff');
  const hydrated = useHydrated();
  const [open, setOpen] = useState<Window | null>(null);
  const [done, setDone] = useState<{ text: string } | null>(null);
  const name = shownName(member);
  const stopped = member.accesses.length === 0;
  const isOwner = member.accesses.some((a) => a.role === 'OWNER');
  const canAdd = !scope.readOnly && !member.self && !isOwner;
  const canStop = !scope.readOnly && member.stoppable;

  const close = () => setOpen(null);
  const finish = (text: string) => () => {
    setDone({ text });
    close();
  };

  const facts: Fact[] = [
    ...(member.displayName && member.email
      ? [{ key: 'email', label: t('member.email'), value: <Email value={member.email} /> }]
      : []),
    {
      key: 'since',
      label: t('member.since'),
      value: <bdi dir="ltr">{formatDay(member.since)}</bdi>,
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-8" data-testid="staff-member">
      <RecordHeader
        breadcrumb={
          <PageBreadcrumb
            parents={[{ href: '/settings/staff', label: t('title') }]}
            current={<bdi>{name}</bdi>}
          />
        }
        title={
          <PageTitle focusKey={done && open === null ? done.text : null} className="break-words">
            <bdi>{name}</bdi>
          </PageTitle>
        }
        badges={member.self && <Badge variant="secondary">{t('you')}</Badge>}
        facts={<Facts facts={facts} />}
        actions={
          canStop && (
            <Button
              variant="destructive"
              disabled={!hydrated}
              onClick={() => setOpen({ kind: 'stop' })}
              data-testid="member-stop"
            >
              <BanIcon data-icon="inline-start" aria-hidden />
              {t('menu.stop')}
            </Button>
          )
        }
      />

      <div className={cn('grid items-start gap-x-14 gap-y-8', history && 'lg:grid-cols-2')}>
        <div className="flex min-w-0 flex-col gap-9">
          <Section
            title={t('member.accesses')}
            testId="member-accesses"
            actions={
              canAdd && (
                <Button
                  variant="outline"
                  disabled={!hydrated}
                  onClick={() => setOpen({ kind: 'add' })}
                  data-testid="member-add"
                >
                  <PlusIcon data-icon="inline-start" aria-hidden />
                  {stopped ? t('menu.again') : t('member.add')}
                </Button>
              )
            }
          >
            {stopped ? (
              <Stopped member={member} showPlaces={scope.severalSchools} />
            ) : (
              <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                {member.accesses.map((access) => (
                  <li
                    key={access.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    data-testid="member-access"
                  >
                    <AccessLine access={access} showPlace={scope.severalSchools} />
                    {access.manageable && !scope.readOnly && !isOwner && (
                      <span className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
                        <Button
                          variant="outline"
                          disabled={!hydrated}
                          onClick={() => setOpen({ kind: 'change', access })}
                          data-testid="access-change"
                        >
                          <PencilIcon data-icon="inline-start" aria-hidden />
                          {t('member.change')}
                        </Button>
                        <Button
                          variant="destructive"
                          disabled={!hydrated}
                          onClick={() => setOpen({ kind: 'remove', access })}
                          data-testid="access-remove"
                        >
                          {t('member.remove')}
                        </Button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {canStop && (
              <p className="text-muted-foreground">
                {member.accesses.length > 1 && `${t('member.sum')} `}
                {t('member.atOnce')}
              </p>
            )}
            {isOwner && !member.self && (
              <p className="text-muted-foreground">{t('member.ownerNote')}</p>
            )}
          </Section>
          {classes}
        </div>
        {history}
      </div>

      {(open?.kind === 'add' || open?.kind === 'change') && (
        <AccessDialog
          tenantId={tenantId}
          member={member}
          access={open.kind === 'change' ? open.access : undefined}
          scope={scope}
          add={actions.add}
          change={actions.change}
          classesOf={actions.classesOf}
          onDone={finish(
            open.kind === 'change' ? t('done.changed', { name }) : t('done.added', { name }),
          )}
          onClose={close}
        />
      )}
      {open?.kind === 'remove' && (
        <RemoveDialog
          tenantId={tenantId}
          member={member}
          access={open.access}
          showPlaces={scope.severalSchools}
          remove={actions.remove}
          classesOf={actions.classesOf}
          onDone={finish(t('done.removed', { name }))}
          onClose={close}
        />
      )}
      {open?.kind === 'stop' && (
        <StopDialog
          tenantId={tenantId}
          member={member}
          showPlaces={scope.severalSchools}
          stop={actions.stop}
          classesOf={actions.classesOf}
          onDone={finish(t('done.stopped', { name }))}
          onClose={close}
        />
      )}
      {done && <ResultToast tone="success" text={done.text} trigger={done} testId="staff-done" />}
    </div>
  );
}

function Stopped({ member, showPlaces }: { member: StaffMember; showPlaces: boolean }) {
  const t = useTranslations('staff');
  if (!member.stopped) return <p>{t('member.none')}</p>;
  return (
    <div
      className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-3"
      data-testid="member-stopped"
    >
      <p>
        {t.rich(member.stopped.stoppedBy ? 'member.stoppedBy' : 'member.stopped', {
          date: formatDay(member.stopped.stoppedAt),
          name: member.stopped.stoppedBy ?? '',
          b: (chunks) => <bdi>{chunks}</bdi>,
          ltr: (chunks) => <bdi dir="ltr">{chunks}</bdi>,
        })}
      </p>
      <AccessLines accesses={member.stopped.accesses} showPlace={showPlaces} />
    </div>
  );
}
