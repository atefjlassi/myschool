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
 * AC-8: an offered level, class or service that is referenced cannot be deleted; the dialog names
 * what is in use and offers "Désactiver" instead.
 */
export function InUseDialog({
  open,
  names,
  pending,
  onDeactivate,
  onCancel,
}: {
  open: boolean;
  names: string[];
  pending: boolean;
  onDeactivate: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations('setup');
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent closeLabel={t('common.cancel')} data-testid="in-use-dialog">
        <DialogHeader>
          <DialogTitle>{t('inUse.title')}</DialogTitle>
          <DialogDescription>{t('inUse.description')}</DialogDescription>
        </DialogHeader>
        <ul className="list-disc ps-5 text-sm" data-testid="in-use-names">
          {names.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button onClick={onDeactivate} disabled={pending} data-testid="in-use-deactivate">
            {pending ? t('common.saving') : t('inUse.deactivate')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
