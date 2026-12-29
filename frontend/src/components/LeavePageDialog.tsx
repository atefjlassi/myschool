import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/** The question of `useLeavePage` on a settings page: stay is the first choice. */
export function LeavePageDialog({
  open,
  onStay,
  onLeave,
}: {
  open: boolean;
  onStay: () => void;
  onLeave: () => void;
}) {
  const t = useTranslations('setup.leave');
  const stay = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onStay()}>
      <DialogContent closeLabel={t('stay')} initialFocus={stay} data-testid="leave-page">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('body')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onLeave} data-testid="leave-page-confirm">
            {t('leave')}
          </Button>
          <Button ref={stay} onClick={onStay} data-testid="leave-page-stay">
            {t('stay')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
