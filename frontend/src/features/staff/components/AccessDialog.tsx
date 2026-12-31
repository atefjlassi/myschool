'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { Notice } from '@/components/Notice';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { addAccess, changeAccess } from '../actions';
import { ALL_SCHOOLS } from '../place';
import type { StaffAccess, StaffMember, StaffScope } from '../types';
import { useStaffAction } from '../use-staff-action';
import { AccessFields, emptyAccess } from './AccessFields';
import { AccessLines, nameTag, shownName } from './bits';
import { StaffFailure } from './StaffFailure';

/** Adds an access, also after a stop, or changes one (AC-20, AC-27). The accesses of today stay in sight. */
export function AccessDialog({
  tenantId,
  member,
  access,
  scope,
  add,
  change,
  onDone,
  onClose,
}: {
  tenantId: string;
  member: StaffMember;
  /** The access to change; without it, one is added. */
  access?: StaffAccess;
  scope: StaffScope;
  add: typeof addAccess;
  change: typeof changeAccess;
  onDone: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('staff');
  const { pending, failure, run } = useStaffAction();
  const before = access && {
    role: access.role as string,
    place: access.establishment?.id ?? ALL_SCHOOLS,
  };
  const [{ role, place }, setAccess] = useState(before ?? emptyAccess(scope));
  const stopped = member.accesses.length === 0;
  const shown = stopped ? (member.stopped?.accesses ?? []) : member.accesses;
  const name = shownName(member);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (before && before.role === role && before.place === place) return onClose();
    run(
      () =>
        access
          ? change(tenantId, member.userId, access, { role, place })
          : add(tenantId, member.userId, { role, place }),
      onDone,
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t('close')}
        className={`${SHEET_CONTENT} max-h-[95dvh] overflow-y-auto sm:max-w-lg`}
        data-testid="access-dialog"
      >
        <DialogHeader>
          <DialogTitle className="pe-8 text-lg leading-snug font-semibold">
            {t.rich(access ? 'access.changeTitle' : 'access.addTitle', { name, b: nameTag })}
          </DialogTitle>
        </DialogHeader>
        <form noValidate onSubmit={submit} className="flex flex-col gap-5">
          {shown.length > 0 && (
            <div
              className="flex flex-wrap gap-x-3 gap-y-1.5 rounded-lg bg-muted px-3.5 py-3"
              data-testid="access-today"
            >
              <span className="text-muted-foreground">
                {stopped ? t('access.before') : t('access.today')}
              </span>
              <AccessLines accesses={shown} showPlace={scope.severalSchools} />
            </div>
          )}
          <AccessFields
            scope={scope}
            role={role}
            place={place}
            onRoleChange={(value) => setAccess((a) => ({ ...a, role: value }))}
            onPlaceChange={(value) => setAccess((a) => ({ ...a, place: value }))}
            errors={failure?.fieldErrors}
          />
          {!access && (
            <p className="text-muted-foreground">
              {stopped ? t('access.againHelp') : t('access.addHelp')}
            </p>
          )}
          {access?.role === 'DIRECTOR' && member.pendingInvitations > 0 && (
            <Notice tone="warning" testId="access-invitations">
              <span>
                {t.rich('access.someInvitations', {
                  count: member.pendingInvitations,
                  name,
                  b: nameTag,
                })}
              </span>
            </Notice>
          )}
          <StaffFailure failure={failure} />
          <DialogFooter className={SHEET_FOOTER}>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('close')}
            </Button>
            <Button type="submit" disabled={pending} data-testid="access-submit">
              {pending ? t('saving') : access ? t('access.save') : t('access.add')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
