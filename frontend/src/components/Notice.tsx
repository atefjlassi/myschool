import {
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  type LucideIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

export type NoticeTone = 'default' | 'info' | 'success' | 'warning' | 'destructive';

const ICONS: Record<NoticeTone, LucideIcon> = {
  default: InfoIcon,
  info: InfoIcon,
  success: CircleCheckIcon,
  warning: TriangleAlertIcon,
  destructive: CircleAlertIcon,
};

/**
 * Message inside a page, form or dialog. It is silent unless `role` says how to announce it: `alert`
 * for a failure, `status` for a result, `note` for a remark.
 */
export function Notice({
  tone = 'default',
  role,
  icon,
  title,
  action,
  testId,
  className,
  children,
}: {
  tone?: NoticeTone;
  role?: 'alert' | 'status' | 'note';
  /** Instead of the icon of the tone. */
  icon?: LucideIcon;
  title?: ReactNode;
  /** After the text, or under it when there is no room. */
  action?: ReactNode;
  testId?: string;
  className?: string;
  children?: ReactNode;
}) {
  const Icon = icon ?? ICONS[tone];
  return (
    <Alert variant={tone} role={role} data-testid={testId} className={className}>
      <Icon aria-hidden />
      {title && <AlertTitle>{title}</AlertTitle>}
      {(children || action) && (
        <AlertDescription className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">{children}</div>
          {action}
        </AlertDescription>
      )}
    </Alert>
  );
}
