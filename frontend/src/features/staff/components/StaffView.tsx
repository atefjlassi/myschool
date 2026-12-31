'use client';

import {
  BanIcon,
  EllipsisVerticalIcon,
  MailIcon,
  PencilIcon,
  PlusIcon,
  SearchXIcon,
  XIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { tabClass } from '@/components/NavTabs';
import { PageHeader } from '@/components/PageHeader';
import { PageTitle } from '@/components/PageTitle';
import { ResultToast } from '@/components/ResultToast';
import { type Choice, SelectInput } from '@/components/SelectInput';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useHydrated } from '@/components/use-hydrated';
import type { teacherClassNames } from '@/features/teaching/actions';
import { Link, useRouter } from '@/i18n/navigation';
import { formatDay } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type {
  addAccess,
  cancelInvitation,
  changeAccess,
  inviteStaff,
  resendInvitation,
  stopStaff,
} from '../actions';
import { filterStaff, NO_FILTERS, type StaffFilters } from '../filter';
import type { Staff, StaffInvitation, StaffIssued, StaffMember, StaffScope } from '../types';
import { useStaffAction } from '../use-staff-action';
import { AccessDialog } from './AccessDialog';
import { AccessLines, Email, shownName } from './bits';
import { InvitationLink, InviteDialog } from './InviteDialog';
import { StaffFailure } from './StaffFailure';
import { CancelInvitationDialog, StopDialog } from './StopDialog';

export type StaffActions = {
  invite: typeof inviteStaff;
  resend: typeof resendInvitation;
  cancel: typeof cancelInvitation;
  add: typeof addAccess;
  change: typeof changeAccess;
  stop: typeof stopStaff;
  classesOf: typeof teacherClassNames;
};

type Tab = 'active' | 'stopped';

type Window =
  | { kind: 'invite' }
  | { kind: 'link'; issued: StaffIssued }
  | { kind: 'cancel'; invitation: StaffInvitation }
  | { kind: 'stop'; member: StaffMember }
  | { kind: 'again'; member: StaffMember };

/** Paramètres → Personnel (F-107 AC-1 to AC-6): people and invitations, then people whose access is stopped. */
export function StaffView({
  tenantId,
  staff,
  scope,
  actions,
}: {
  tenantId: string;
  staff: Staff;
  scope: StaffScope;
  actions: StaffActions;
}) {
  const t = useTranslations('staff');
  const hydrated = useHydrated();
  const [tab, setTab] = useState<Tab>('active');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [open, setOpen] = useState<Window | null>(null);
  const [done, setDone] = useState<{ text: string } | null>(null);
  const { pending: sending, failure, run } = useStaffAction();

  const close = () => setOpen(null);
  const finish = (text: string) => {
    setDone({ text });
    close();
  };

  const all = filterStaff(staff, NO_FILTERS);
  const shown = filterStaff(staff, filters);
  const nobody =
    all.stopped.length === 0 && all.invitations.length === 0 && all.active.every((m) => m.self);
  const canInvite = !scope.readOnly;
  const inviteButton = (label: string) => (
    <Button
      disabled={!hydrated}
      onClick={() => setOpen({ kind: 'invite' })}
      data-testid="staff-invite"
    >
      <PlusIcon data-icon="inline-start" aria-hidden />
      {label}
    </Button>
  );

  const rows: Row[] =
    tab === 'active'
      ? [
          ...shown.active.map((member): Row => ({ kind: 'member', member })),
          ...shown.invitations.map((invitation): Row => ({ kind: 'invitation', invitation })),
        ]
      : shown.stopped.map((member): Row => ({ kind: 'stopped', member }));

  const rowProps = {
    scope,
    busy: sending || !hydrated,
    onStop: (member: StaffMember) => setOpen({ kind: 'stop', member }),
    onAgain: (member: StaffMember) => setOpen({ kind: 'again', member }),
    onCancel: (invitation: StaffInvitation) => setOpen({ kind: 'cancel', invitation }),
    onResend: (invitation: StaffInvitation) =>
      run(
        () => actions.resend(tenantId, invitation.id),
        (issued) => setOpen({ kind: 'link', issued }),
      ),
  };

  return (
    <div className="flex min-w-0 flex-col gap-5" data-testid="staff-page">
      <PageHeader className="flex-nowrap items-center">
        <PageTitle>{t('title')}</PageTitle>
        {canInvite && !nobody && inviteButton(t('inviteShort'))}
      </PageHeader>

      {nobody ? (
        <EmptyState
          icon={MailIcon}
          title={<h2>{t('empty.title')}</h2>}
          description={t('empty.text')}
          action={canInvite && inviteButton(t('invite.title'))}
          testId="staff-empty"
          className="py-20"
        />
      ) : (
        <>
          <div role="group" aria-label={t('tabs')} className="flex gap-5 overflow-x-auto border-b">
            {(['active', 'stopped'] as const).map((key) => (
              <Button
                key={key}
                variant="ghost"
                className={cn(tabClass, 'hover:bg-transparent aria-pressed:bg-transparent')}
                aria-pressed={tab === key}
                disabled={!hydrated}
                onClick={() => setTab(key)}
                data-testid={`staff-tab-${key}`}
              >
                {t(`tab.${key}`)}
                <Badge variant="secondary" className="tabular-nums">
                  {key === 'active'
                    ? all.active.length + all.invitations.length
                    : all.stopped.length}
                </Badge>
              </Button>
            ))}
          </div>
          <Filters scope={scope} filters={filters} onChange={setFilters} />
          {rows.length === 0 ? (
            <EmptyState
              icon={SearchXIcon}
              title={
                <h2>
                  {tab === 'stopped' && all.stopped.length === 0
                    ? t('empty.stopped')
                    : t('empty.noResult')}
                </h2>
              }
              testId="staff-no-result"
            />
          ) : (
            <>
              <StaffTable rows={rows} tab={tab} {...rowProps} />
              <StaffCards rows={rows} {...rowProps} />
            </>
          )}
          {tab === 'stopped' && all.stopped.length > 0 && (
            <p className="text-muted-foreground">{t('stoppedNote')}</p>
          )}
          {tab === 'active' && !scope.isOwner && !scope.allSchools && (
            <p className="text-muted-foreground">{t('ownerNote')}</p>
          )}
        </>
      )}

      {open?.kind === 'invite' && (
        <InviteDialog
          tenantId={tenantId}
          scope={scope}
          invite={actions.invite}
          resend={actions.resend}
          onClose={close}
        />
      )}
      {open?.kind === 'link' && (
        <InvitationLink
          key={open.issued.invitationUrl}
          tenantId={tenantId}
          issued={open.issued}
          resend={actions.resend}
          onIssued={(issued) => setOpen({ kind: 'link', issued })}
          onClose={close}
        />
      )}
      {open?.kind === 'cancel' && (
        <CancelInvitationDialog
          tenantId={tenantId}
          invitation={open.invitation}
          cancel={actions.cancel}
          onDone={() => finish(t('done.cancelled'))}
          onClose={close}
        />
      )}
      {open?.kind === 'stop' && (
        <StopDialog
          tenantId={tenantId}
          member={open.member}
          showPlaces={scope.severalSchools}
          stop={actions.stop}
          classesOf={actions.classesOf}
          onDone={() => finish(t('done.stopped', { name: shownName(open.member) }))}
          onClose={close}
        />
      )}
      {open?.kind === 'again' && (
        <AccessDialog
          tenantId={tenantId}
          member={open.member}
          scope={scope}
          add={actions.add}
          change={actions.change}
          classesOf={actions.classesOf}
          onDone={() => finish(t('done.added', { name: shownName(open.member) }))}
          onClose={close}
        />
      )}
      <StaffFailure failure={failure} />
      {done && <ResultToast tone="success" text={done.text} trigger={done} testId="staff-done" />}
    </div>
  );
}

function Filters({
  scope,
  filters,
  onChange,
}: {
  scope: StaffScope;
  filters: StaffFilters;
  onChange: (filters: StaffFilters) => void;
}) {
  const t = useTranslations('staff');
  const tRoles = useTranslations('roles');
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const lists: Array<{ name: 'school' | 'role'; all: string; options: Choice[] }> = [
    ...(scope.schools.length > 1
      ? [
          {
            name: 'school' as const,
            all: t('filter.allSchools'),
            options: scope.schools.map((s) => ({ value: s.id, label: s.label })),
          },
        ]
      : []),
    {
      name: 'role',
      all: t('filter.allRoles'),
      options: [...(scope.isOwner ? (['OWNER'] as const) : []), ...scope.roles].map((r) => ({
        value: r,
        label: tRoles(r),
      })),
    },
  ];
  const active = lists.filter((l) => filters[l.name]).length;
  return (
    <div role="search" className="flex flex-col gap-3 md:flex-row md:items-end">
      <div className="flex min-w-0 flex-1 items-end gap-2">
        <Field className="min-w-0">
          <FieldLabel htmlFor="staff-search">{t('filter.search')}</FieldLabel>
          <Input
            id="staff-search"
            type="search"
            dir="auto"
            autoComplete="off"
            placeholder={t('filter.placeholder')}
            value={filters.q}
            disabled={!hydrated}
            onChange={(e) => onChange({ ...filters, q: e.target.value })}
            data-testid="staff-search"
          />
        </Field>
        <Button
          variant="outline"
          className="md:hidden"
          aria-expanded={open}
          aria-controls="staff-filters"
          disabled={!hydrated}
          onClick={() => setOpen((o) => !o)}
          data-testid="staff-filters-toggle"
        >
          {t('filter.toggle')}
          {active > 0 && <Badge variant="secondary">{active}</Badge>}
        </Button>
      </div>
      <div
        id="staff-filters"
        className={cn('gap-3 max-md:flex-col md:flex', open ? 'flex' : 'max-md:hidden')}
      >
        {lists.map((list) => (
          <Field key={list.name} className="md:w-40">
            <FieldLabel htmlFor={`staff-filter-${list.name}`}>
              {t(`filter.${list.name}`)}
            </FieldLabel>
            <SelectInput
              id={`staff-filter-${list.name}`}
              className="w-full"
              value={filters[list.name]}
              disabled={!hydrated}
              onValueChange={(value) => onChange({ ...filters, [list.name]: value })}
              options={[{ value: '', label: list.all }, ...list.options]}
              data-testid={`staff-filter-${list.name}`}
            />
          </Field>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ rows

type Row =
  | { kind: 'member'; member: StaffMember }
  | { kind: 'stopped'; member: StaffMember }
  | { kind: 'invitation'; invitation: StaffInvitation };

type RowActions = {
  scope: StaffScope;
  busy: boolean;
  onStop: (member: StaffMember) => void;
  onAgain: (member: StaffMember) => void;
  onCancel: (invitation: StaffInvitation) => void;
  onResend: (invitation: StaffInvitation) => void;
};

const keyOf = (row: Row) => (row.kind === 'invitation' ? row.invitation.id : row.member.userId);
const accessesOf = (row: Row) =>
  row.kind === 'invitation'
    ? [row.invitation]
    : row.kind === 'stopped'
      ? (row.member.stopped?.accesses ?? [])
      : row.member.accesses;

function StaffTable({ rows, tab, ...props }: { rows: Row[]; tab: Tab } & RowActions) {
  const t = useTranslations('staff');
  return (
    <div className="overflow-hidden rounded-xl border bg-card max-md:hidden">
      <Table
        data-testid="staff-table"
        className="[&_:is(td,th):first-child]:ps-4 [&_:is(td,th):last-child]:pe-4"
      >
        <TableHeader>
          <TableRow>
            <TableHead>{t('table.name')}</TableHead>
            <TableHead>
              {tab === 'active' ? t('table.accesses') : t('table.accessesBefore')}
            </TableHead>
            <TableHead>{tab === 'active' ? t('table.state') : t('table.stopped')}</TableHead>
            <TableHead className="text-end">{t('table.actions')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={keyOf(row)} data-testid="staff-row">
              <TableCell>
                <Who row={row} isOwner={props.scope.isOwner} />
              </TableCell>
              <TableCell>
                <AccessLines accesses={accessesOf(row)} showPlace={props.scope.severalSchools} />
              </TableCell>
              <TableCell>
                <State row={row} />
              </TableCell>
              <TableCell className="text-end">
                <RowMenu row={row} {...props} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function StaffCards({ rows, ...props }: { rows: Row[] } & RowActions) {
  return (
    <ul
      data-testid="staff-cards"
      className="divide-y overflow-hidden rounded-xl border bg-card md:hidden"
    >
      {rows.map((row) => (
        <li key={keyOf(row)} className="flex items-start gap-2 p-4 pe-2" data-testid="staff-card">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Who row={row} isOwner={props.scope.isOwner} />
            <AccessLines accesses={accessesOf(row)} showPlace={props.scope.severalSchools} />
            {row.kind !== 'member' && <State row={row} />}
            {row.kind === 'stopped' && <RowMenu row={row} {...props} />}
          </div>
          {row.kind !== 'stopped' && <RowMenu row={row} {...props} />}
        </li>
      ))}
    </ul>
  );
}

/**
 * Name and e-mail. The name opens the page of the person, except one's own, and for a director somebody they cannot
 * change: there is nothing to do there.
 */
function Who({ row, isOwner }: { row: Row; isOwner: boolean }) {
  const t = useTranslations('staff');
  if (row.kind === 'invitation') {
    return <Email value={row.invitation.email} className="font-medium" />;
  }
  const { member } = row;
  const opens = !member.self && (isOwner || member.stoppable || row.kind === 'stopped');
  const name = <bdi>{shownName(member)}</bdi>;
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="flex flex-wrap items-center gap-2 font-medium">
        {opens ? (
          <Link
            href={`/settings/staff/${member.userId}`}
            className="font-medium text-link max-md:-my-2 max-md:py-2"
          >
            {name}
          </Link>
        ) : (
          name
        )}
        {member.self && <Badge variant="secondary">{t('you')}</Badge>}
      </span>
      {member.displayName && <Email value={member.email} className="text-muted-foreground" />}
    </span>
  );
}

function State({ row }: { row: Row }) {
  const t = useTranslations('staff');
  const ltr = (chunks: ReactNode) => <bdi dir="ltr">{chunks}</bdi>;
  if (row.kind === 'member') {
    return (
      <span className="text-muted-foreground">
        {t.rich('state.since', { date: formatDay(row.member.since), ltr })}
      </span>
    );
  }
  if (row.kind === 'stopped') {
    const stop = row.member.stopped;
    if (!stop) return null;
    return (
      <span className="flex flex-col gap-0.5">
        <span>{t.rich('state.stoppedOn', { date: formatDay(stop.stoppedAt), ltr })}</span>
        {stop.stoppedBy && (
          <span className="text-muted-foreground">
            {t.rich('state.stoppedBy', {
              name: stop.stoppedBy,
              b: (chunks) => <bdi>{chunks}</bdi>,
            })}
          </span>
        )}
      </span>
    );
  }
  const expired = row.invitation.status === 'EXPIRED';
  return (
    <span className="flex flex-col items-start gap-1">
      <Badge variant={expired ? 'destructive' : 'warning'}>
        {expired ? t('state.expired') : t('state.invited')}
      </Badge>
      <span className="text-xs text-muted-foreground">
        {expired
          ? t.rich('state.sentOn', { date: formatDay(row.invitation.sentAt), ltr })
          : t.rich('state.until', { date: formatDay(row.invitation.expiresAt), ltr })}
      </span>
    </span>
  );
}

function RowMenu({
  row,
  scope,
  busy,
  onStop,
  onAgain,
  onCancel,
  onResend,
}: { row: Row } & RowActions) {
  const t = useTranslations('staff');
  const router = useRouter();
  if (scope.readOnly) return null;
  if (row.kind === 'stopped') {
    return (
      <Button
        variant="outline"
        className="max-md:w-full"
        disabled={busy}
        onClick={() => onAgain(row.member)}
        data-testid="staff-again"
      >
        {t('menu.again')}
      </Button>
    );
  }
  const mine = row.kind === 'invitation' ? row.invitation.manageable : row.member.stoppable;
  if (!mine) return null;
  const name = row.kind === 'invitation' ? row.invitation.email : shownName(row.member);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={busy}
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('menu.label', { name })}
            data-testid="staff-menu"
          />
        }
      >
        <EllipsisVerticalIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-56">
        {row.kind === 'invitation' ? (
          <>
            <DropdownMenuItem
              onClick={() => onResend(row.invitation)}
              data-testid="staff-menu-resend"
            >
              <MailIcon aria-hidden />
              {t('menu.resend')}
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => onCancel(row.invitation)}
              data-testid="staff-menu-cancel"
            >
              <XIcon aria-hidden />
              {t('menu.cancel')}
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuItem
              onClick={() => router.push(`/settings/staff/${row.member.userId}`)}
              data-testid="staff-menu-open"
            >
              <PencilIcon aria-hidden />
              {t('menu.open')}
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => onStop(row.member)}
              data-testid="staff-menu-stop"
            >
              <BanIcon aria-hidden />
              {t('menu.stop')}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
