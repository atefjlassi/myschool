'use client';

import { useTranslations } from 'next-intl';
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
 * A referenced record cannot be deleted: the dialog says why and offers the alternative (F-101
 * AC-8 "Désactiver" by default; F-102 "Archiver"). Texts are props; the defaults are F-101's.
 */
export function InUseDialog({
  open,
  names,
  pending,
  onDeactivate,
  onCancel,
  title,
  description,
  actionLabel,
}: {
  open: boolean;
  names?: string[];
  title?: string;
  description?: string;
  actionLabel?: string;
  pending: boolean;
  onDeactivate: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations('setup');
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent closeLabel={t('common.cancel')} data-testid="in-use-dialog">
        <DialogHeader>
          <DialogTitle>{title ?? t('inUse.title')}</DialogTitle>
          <DialogDescription>{description ?? t('inUse.description')}</DialogDescription>
        </DialogHeader>
        {names && names.length > 0 && (
          <ul className="list-disc ps-5 text-sm" data-testid="in-use-names">
            {names.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button onClick={onDeactivate} disabled={pending} data-testid="in-use-deactivate">
            {pending ? t('common.saving') : (actionLabel ?? t('inUse.deactivate'))}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
