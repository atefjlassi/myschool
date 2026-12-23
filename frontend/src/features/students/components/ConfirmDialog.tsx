'use client';

import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { useTranslations } from 'next-intl';
import { type ReactNode, useRef } from 'react';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/**
 * Confirmation dialog (design §6 focus rules): focus goes to the title, so the screen reader reads
 * the title and the consequence first; the destructive button is never the default focus.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  children,
  confirmLabel,
  destructive = false,
  refused = false,
  pending,
  errorCode,
  onConfirm,
  onCancel,
  testId,
}: {
  open: boolean;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  /** Not possible: `children` say why and there is nothing to confirm. */
  refused?: boolean;
  pending: boolean;
  errorCode?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  testId: string;
}) {
  const t = useTranslations('students');
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent
        closeLabel={t('common.close')}
        className={SHEET_CONTENT}
        initialFocus={titleRef}
        data-testid={testId}
      >
        <DialogHeader>
          <DialogTitle ref={titleRef} tabIndex={-1} className="outline-none">
            {title}
          </DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
        <ActionErrorMessage code={errorCode ?? undefined} testId={`${testId}-error`} />
        <DialogFooter className={SHEET_FOOTER}>
          <Button variant="outline" onClick={onCancel}>
            {refused ? t('common.close') : t('common.cancel')}
          </Button>
          {!refused && (
            <Button
              variant={destructive ? 'destructive' : 'default'}
              onClick={onConfirm}
              disabled={pending}
              data-testid={`${testId}-confirm`}
            >
              {pending ? t('common.saving') : confirmLabel}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
