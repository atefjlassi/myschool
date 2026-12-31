'use client';

import { CheckIcon, CopyIcon, MailIcon, PlusIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useRef, useState } from 'react';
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
import { FieldErrorText, FieldText } from '@/components/FieldText';
import { Flag } from '@/components/Flag';
import { Notice } from '@/components/Notice';
import { ResultToast } from '@/components/ResultToast';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { formatDay } from '@/lib/dates';
import type { inviteStaff, resendInvitation } from '../actions';
import { ALL_SCHOOLS } from '../place';
import type { StaffIssued, StaffRole, StaffScope } from '../types';
import { useFirstError } from '../use-first-error';
import { useStaffAction } from '../use-staff-action';
import { AccessFields, emptyAccess } from './AccessFields';
import { Email } from './bits';
import { StaffFailure } from './StaffFailure';

/** Refusals about the person: shown under the e-mail, not in a toast. */
const EMAIL_CODES = ['invitation.alreadyMember', 'invitation.alreadyPending', 'staff.ownAccess'];

/** Invites a person, then shows the link once (AC-7, AC-13). */
export function InviteDialog({
  tenantId,
  scope,
  invite,
  resend,
  onClose,
}: {
  tenantId: string;
  scope: StaffScope;
  invite: typeof inviteStaff;
  resend: typeof resendInvitation;
  onClose: () => void;
}) {
  const [issued, setIssued] = useState<StaffIssued | null>(null);
  return issued ? (
    <InvitationLink
      key={issued.invitationUrl}
      tenantId={tenantId}
      issued={issued}
      resend={resend}
      onAnother={() => setIssued(null)}
      onIssued={setIssued}
      onClose={onClose}
    />
  ) : (
    <InviteForm
      tenantId={tenantId}
      scope={scope}
      invite={invite}
      onIssued={setIssued}
      onClose={onClose}
    />
  );
}

function InviteForm({
  tenantId,
  scope,
  invite,
  onIssued,
  onClose,
}: {
  tenantId: string;
  scope: StaffScope;
  invite: typeof inviteStaff;
  onIssued: (issued: StaffIssued) => void;
  onClose: () => void;
}) {
  const t = useTranslations('staff');
  const tLanguages = useTranslations('languages');
  const locale = useLocale();
  const { pending, failure, run, clear } = useStaffAction();
  const form = useFirstError(failure);
  const [email, setEmail] = useState('');
  const [{ role, place }, setAccess] = useState(emptyAccess(scope));
  const [language, setLanguage] = useState(locale);
  const about = failure?.code && EMAIL_CODES.includes(failure.code) ? failure.code : undefined;
  const emailMessage = useEmailMessage(about, { role, place }, scope);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!pending) run(() => invite(tenantId, { email, role, place, language }), onIssued);
  }

  /** A message about this person and access is wrong as soon as one of them changes. */
  const changed = () => about && clear();

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t('close')}
        className={`${SHEET_CONTENT} ${TALL_CONTENT}`}
        data-testid="invite-dialog"
      >
        <DialogHeader className={TALL_HEADER}>
          <DialogTitle className="text-lg font-semibold">{t('invite.title')}</DialogTitle>
        </DialogHeader>
        <form ref={form} noValidate onSubmit={submit} className={TALL_FORM}>
          <div className={TALL_BODY}>
            <div>
              <FieldText
                id="staff-email"
                label={t('invite.email')}
                type="email"
                dir="ltr"
                autoComplete="off"
                placeholder="nom@exemple.tn"
                maxLength={320}
                value={email}
                onValueChange={(value) => {
                  setEmail(value);
                  changed();
                }}
                error={about ? undefined : failure?.fieldErrors?.email}
                aria-invalid={about || failure?.fieldErrors?.email ? true : undefined}
                aria-describedby={
                  about || failure?.fieldErrors?.email ? 'staff-email-error' : undefined
                }
              />
              {about && (
                <div className="mt-2">
                  <FieldErrorText
                    id="staff-email-error"
                    code={about}
                    message={emailMessage}
                    testId="staff-email-error"
                  />
                </div>
              )}
            </div>
            <AccessFields
              scope={scope}
              role={role}
              place={place}
              onRoleChange={(value) => {
                setAccess((a) => ({ ...a, role: value }));
                changed();
              }}
              onPlaceChange={(value) => {
                setAccess((a) => ({ ...a, place: value }));
                changed();
              }}
              errors={failure?.fieldErrors}
            />
            {/* F-111 AC-4: always the same text, whatever the e-mail is (ADR-0013). */}
            {role === 'TEACHER' && (
              <Notice tone="info" testId="invite-other-organization">
                {t('invite.otherOrganization')}
              </Notice>
            )}
            <FieldSet>
              <FieldLegend variant="label">{t('invite.language')}</FieldLegend>
              <RadioGroup
                name="language"
                value={language}
                onValueChange={(value) => setLanguage(String(value))}
                aria-label={t('invite.language')}
                className="grid-cols-2"
              >
                {(['fr', 'ar'] as const).map((l) => (
                  <ChoiceLabel
                    key={l}
                    className="justify-center"
                    data-testid={`staff-language-${l}`}
                  >
                    <RadioGroupItem value={l} />
                    <Flag locale={l} />
                    <span lang={l}>{tLanguages(l)}</span>
                  </ChoiceLabel>
                ))}
              </RadioGroup>
            </FieldSet>
            <StaffFailure failure={about ? null : failure} />
          </div>
          <DialogFooter className={`${SHEET_FOOTER} ${TALL_FOOTER}`}>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('close')}
            </Button>
            <Button type="submit" disabled={pending} data-testid="invite-submit">
              <MailIcon data-icon="inline-start" aria-hidden />
              {pending ? t('sending') : t('invite.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function useEmailMessage(
  code: string | undefined,
  { role, place }: { role: string; place: string },
  scope: StaffScope,
): string | undefined {
  const t = useTranslations('staff');
  switch (code) {
    case 'invitation.alreadyMember': {
      const school = scope.schools.find((s) => s.id === place)?.label;
      const word = t(`invite.roleWord.${role as StaffRole}`);
      return scope.severalSchools && school && place !== ALL_SCHOOLS
        ? t('invite.alreadyMemberAt', { role: word, school })
        : t('invite.alreadyMember', { role: word });
    }
    case 'invitation.alreadyPending':
      return scope.isOwner ? t('invite.alreadyPending') : t('invite.alreadyPendingDirector');
    case 'staff.ownAccess':
      return t('invite.ownEmail');
    default:
      return undefined;
  }
}

/** The link of a new or repeated invitation. It is in no other page: closing the window forgets it. */
export function InvitationLink({
  tenantId,
  issued,
  resend,
  onAnother,
  onIssued,
  onClose,
}: {
  tenantId: string;
  issued: StaffIssued;
  resend: typeof resendInvitation;
  /** Not after a repeat from the list. */
  onAnother?: () => void;
  onIssued: (issued: StaffIssued) => void;
  onClose: () => void;
}) {
  const t = useTranslations('staff');
  const { pending, failure, run } = useStaffAction();
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const failed = issued.emailDelivery === 'FAILED';

  async function copy() {
    try {
      await navigator.clipboard.writeText(issued.invitationUrl);
      setCopied('ok');
    } catch {
      setCopied('failed');
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t('close')}
        className={SHEET_CONTENT}
        initialFocus={title}
        data-testid="invitation-link-dialog"
        data-delivery={issued.emailDelivery}
      >
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1} className="text-lg font-semibold outline-none">
            {failed ? t('link.createdTitle') : t('link.sentTitle')}
          </DialogTitle>
        </DialogHeader>
        {failed ? (
          <Notice tone="warning" role="alert" testId="invitation-email-failed">
            {t('link.failed')}
          </Notice>
        ) : (
          <p role="status">
            {t.rich('link.sent', {
              date: formatDay(issued.invitation.expiresAt),
              email: () => <Email value={issued.invitation.email} className="font-medium" />,
              ltr: (chunks) => <bdi dir="ltr">{chunks}</bdi>,
            })}
          </p>
        )}
        <div className="flex flex-col gap-2">
          {!failed && <span className="font-medium">{t('link.also')}</span>}
          <div className="flex gap-2">
            <Input
              readOnly
              dir="ltr"
              value={issued.invitationUrl}
              aria-label={t('link.label')}
              className="bg-muted"
              onFocus={(e) => e.currentTarget.select()}
              data-testid="invitation-link"
            />
            <Button variant="outline" onClick={copy} data-testid="invitation-link-copy">
              {copied === 'ok' ? (
                <CheckIcon data-icon="inline-start" aria-hidden />
              ) : (
                <CopyIcon data-icon="inline-start" aria-hidden />
              )}
              <span aria-live="polite">{copied === 'ok' ? t('link.copied') : t('link.copy')}</span>
            </Button>
          </div>
          {!failed && <p className="text-muted-foreground">{t('link.once')}</p>}
        </div>
        {copied === 'failed' && <ResultToast tone="destructive" text={t('link.copyFailed')} />}
        <StaffFailure failure={failure} />
        <DialogFooter className={SHEET_FOOTER}>
          {failed ? (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => run(() => resend(tenantId, issued.invitation.id), onIssued)}
              data-testid="invitation-resend"
            >
              <MailIcon data-icon="inline-start" aria-hidden />
              {pending ? t('sending') : t('menu.resend')}
            </Button>
          ) : (
            onAnother && (
              <Button variant="outline" onClick={onAnother} data-testid="invite-another">
                <PlusIcon data-icon="inline-start" aria-hidden />
                {t('link.another')}
              </Button>
            )
          )}
          <Button onClick={onClose} data-testid="invitation-link-close">
            {t('link.done')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
