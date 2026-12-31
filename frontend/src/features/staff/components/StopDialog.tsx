'use client';

import { BanIcon } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type ReactNode, useRef } from 'react';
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
import type { teacherClassNames } from '@/features/teaching/actions';
import { ClassesGone } from '@/features/teaching/components/ClassesGone';
import type { cancelInvitation, removeAccess, stopStaff } from '../actions';
import type { StaffAccess, StaffInvitation, StaffMember } from '../types';
import { useStaffAction } from '../use-staff-action';
import { AccessLine, AccessLines, Email, nameTag, shownName, usePlaceName } from './bits';
import { StaffFailure } from './StaffFailure';

/** A question before something that takes a right away. The focus starts on the question, not on the red button. */
export function Confirm({
  title,
  confirm,
  pending,
  onConfirm,
  onClose,
  testId,
  children,
}: {
  title: ReactNode;
  confirm: ReactNode;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
  testId: string;
  children: ReactNode;
}) {
  const t = useTranslations('staff');
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t('close')}
        className={SHEET_CONTENT}
        initialFocus={titleRef}
        data-testid={testId}
      >
        <DialogHeader>
          <DialogTitle
            ref={titleRef}
            tabIndex={-1}
            className="pe-8 text-lg leading-snug font-semibold outline-none"
          >
            {title}
          </DialogTitle>
        </DialogHeader>
        {children}
        <DialogFooter className={SHEET_FOOTER}>
          <Button variant="outline" onClick={onClose}>
            {t('close')}
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            disabled={pending}
            data-testid={`${testId}-confirm`}
          >
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** AC-22, AC-25: what stops, for whom, and how many invitations go with it. */
export function StopDialog({
  tenantId,
  member,
  showPlaces,
  stop,
  classesOf,
  onDone,
  onClose,
}: {
  tenantId: string;
  member: StaffMember;
  showPlaces: boolean;
  stop: typeof stopStaff;
  classesOf: typeof teacherClassNames;
  onDone: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('staff');
  const { pending, failure, run } = useStaffAction();
  return (
    <Confirm
      title={t.rich('stop.title', { name: shownName(member), b: nameTag })}
      confirm={
        <>
          <BanIcon data-icon="inline-start" aria-hidden />
          {pending ? t('saving') : t('stop.confirm')}
        </>
      }
      pending={pending}
      onConfirm={() => run(() => stop(tenantId, member.userId), onDone)}
      onClose={onClose}
      testId="stop-dialog"
    >
      <StopText member={member} showPlaces={showPlaces} />
      <ClassesGone
        tenantId={tenantId}
        userId={member.userId}
        accesses={member.accesses.filter((a) => a.manageable)}
        load={classesOf}
      />
      <StaffFailure failure={failure} />
    </Confirm>
  );
}

function StopText({ member, showPlaces }: { member: StaffMember; showPlaces: boolean }) {
  const t = useTranslations('staff');
  const format = useFormatter();
  const placeName = usePlaceName();
  const name = shownName(member);
  const stopped = member.accesses.filter((a) => a.manageable);
  const places = [
    ...new Map(
      stopped.flatMap((a) =>
        a.establishment ? [[a.establishment.id, placeName(a.establishment)]] : [],
      ),
    ).values(),
  ];
  const everywhere = stopped.some((a) => !a.establishment);
  return (
    <>
      <p>
        {showPlaces && !everywhere
          ? t.rich('stop.textAt', {
              name,
              places: format.list(places, { type: 'disjunction' }),
              b: nameTag,
            })
          : t.rich('stop.textAll', { name, b: nameTag })}{' '}
        {t('stop.keeps')}
      </p>
      {member.pendingInvitations > 0 && (
        <Notice tone="warning" testId="stop-invitations">
          <span>
            {t.rich('stop.invitations', { count: member.pendingInvitations, name, b: nameTag })}
          </span>
        </Notice>
      )}
    </>
  );
}

/** AC-20: what goes and what is left. The last access is a stop, with its text. */
export function RemoveDialog({
  tenantId,
  member,
  access,
  showPlaces,
  remove,
  classesOf,
  onDone,
  onClose,
}: {
  tenantId: string;
  member: StaffMember;
  access: StaffAccess;
  showPlaces: boolean;
  remove: typeof removeAccess;
  classesOf: typeof teacherClassNames;
  onDone: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('staff');
  const { pending, failure, run } = useStaffAction();
  const left = member.accesses.filter((a) => a.id !== access.id);
  return (
    <Confirm
      title={t.rich('remove.title', { name: shownName(member), b: nameTag })}
      confirm={pending ? t('saving') : t('remove.confirm')}
      pending={pending}
      onConfirm={() => run(() => remove(tenantId, member.userId, access), onDone)}
      onClose={onClose}
      testId="remove-dialog"
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-8 gap-y-3">
        <dt className="text-muted-foreground">{t('remove.goes')}</dt>
        <dd>
          <AccessLine access={access} showPlace={showPlaces} />
        </dd>
        <dt className="text-muted-foreground">{t('remove.left')}</dt>
        <dd data-testid="remove-left">
          {left.length > 0 ? (
            <AccessLines accesses={left} showPlace={showPlaces} />
          ) : (
            t('remove.nothing')
          )}
        </dd>
      </dl>
      {left.length === 0 && <StopText member={member} showPlaces={showPlaces} />}
      <ClassesGone
        tenantId={tenantId}
        userId={member.userId}
        accesses={[access]}
        load={classesOf}
      />
      {left.length > 0 && access.role === 'DIRECTOR' && member.pendingInvitations > 0 && (
        <Notice tone="warning" testId="remove-invitations">
          <span>
            {t.rich('access.someInvitations', {
              count: member.pendingInvitations,
              name: shownName(member),
              b: nameTag,
            })}
          </span>
        </Notice>
      )}
      <StaffFailure failure={failure} />
    </Confirm>
  );
}

/** AC-14: the link stops working at once. */
export function CancelInvitationDialog({
  tenantId,
  invitation,
  cancel,
  onDone,
  onClose,
}: {
  tenantId: string;
  invitation: StaffInvitation;
  cancel: typeof cancelInvitation;
  onDone: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('staff');
  const { pending, failure, run } = useStaffAction();
  return (
    <Confirm
      title={t('cancel.title')}
      confirm={pending ? t('saving') : t('menu.cancel')}
      pending={pending}
      onConfirm={() => run(() => cancel(tenantId, invitation.id), onDone)}
      onClose={onClose}
      testId="cancel-dialog"
    >
      <p>
        {t.rich('cancel.text', {
          email: () => <Email value={invitation.email} className="font-medium" />,
        })}
      </p>
      <StaffFailure failure={failure} />
    </Confirm>
  );
}
