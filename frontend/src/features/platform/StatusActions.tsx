'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ActionErrorMessage } from './ActionErrorMessage';
import type { ButtonActionResult } from './action-state';
import type { OrganizationStatus } from './types';

type ChangeStatus = (input: {
  organizationId: string;
  status: string;
  version: number;
}) => Promise<ButtonActionResult>;

/**
 * AC-7: one button per status in `allowedTransitions` (the API owns the state machine), each
 * with a confirmation; archiving also requires typing the slug. An archived organization comes back
 * suspended (IMP-001): that button says "Réactiver", not "Suspendre". A 409 (stale version, invalid
 * transition) shows the translated code and reloads the page data.
 */
export function StatusActions({
  organizationId,
  status: current,
  slug,
  version,
  allowedTransitions,
  action,
}: {
  organizationId: string;
  status: OrganizationStatus;
  slug: string;
  version: number;
  allowedTransitions: OrganizationStatus[];
  action: ChangeStatus;
}) {
  const t = useTranslations('platform.statusActions');
  const router = useRouter();
  const [target, setTarget] = useState<OrganizationStatus | null>(null);
  const [typedSlug, setTypedSlug] = useState('');
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();

  if (allowedTransitions.length === 0) {
    return (
      <p data-testid="status-actions-none" className="text-sm text-muted-foreground">
        {t('none')}
      </p>
    );
  }

  function open(status: OrganizationStatus) {
    setErrorCode(undefined);
    setTypedSlug('');
    setTarget(status);
  }

  function confirm() {
    if (!target) return;
    const status = target;
    startTransition(async () => {
      const result = await action({ organizationId, status, version });
      setTarget(null);
      if (!result.ok) {
        setErrorCode(result.code);
        router.refresh();
      }
    });
  }

  const archiving = target === 'ARCHIVED';
  /** Text of a transition. */
  const textOf = (status: OrganizationStatus) =>
    current === 'ARCHIVED' && status === 'SUSPENDED' ? 'RESTORE' : status;
  const isSafe = (status: OrganizationStatus | null) =>
    status !== null && ['ACTIVE', 'RESTORE'].includes(textOf(status));
  return (
    <div className="flex flex-col gap-4">
      <ActionErrorMessage code={errorCode} testId="status-error" />
      <div className="flex flex-wrap gap-2">
        {allowedTransitions.map((status) => (
          <Button
            key={status}
            variant={isSafe(status) ? 'default' : 'destructive'}
            onClick={() => open(status)}
            data-testid={`status-action-${status}`}
          >
            {t(`to.${textOf(status)}`)}
          </Button>
        ))}
      </div>
      <Dialog open={target !== null} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent closeLabel={t('cancel')} data-testid="status-confirm">
          <DialogHeader>
            <DialogTitle>{target && t(`confirm.${textOf(target)}.title`)}</DialogTitle>
            <DialogDescription>
              {target && t(`confirm.${textOf(target)}.description`)}
            </DialogDescription>
          </DialogHeader>
          {archiving && (
            <Field>
              <FieldLabel htmlFor="confirm-slug">{t('typeSlug', { slug })}</FieldLabel>
              <Input
                id="confirm-slug"
                value={typedSlug}
                onChange={(e) => setTypedSlug(e.target.value)}
                autoComplete="off"
                dir="ltr"
                data-testid="confirm-slug"
              />
            </Field>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)}>
              {t('cancel')}
            </Button>
            <Button
              variant={isSafe(target) ? 'default' : 'destructive'}
              onClick={confirm}
              disabled={pending || (archiving && typedSlug.trim() !== slug)}
              data-testid="status-confirm-button"
            >
              {pending ? t('working') : t('confirmButton')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
