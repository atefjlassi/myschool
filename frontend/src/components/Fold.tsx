'use client';

import { ChevronDownIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

/** Block that opens under its title. Its text is found by the browser's search even when closed. */
export function Fold({
  title,
  look = 'box',
  open,
  onOpenChange,
  testId,
  triggerTestId,
  children,
}: {
  title: ReactNode;
  /** `line`: a few more lines of a list, without a frame. */
  look?: 'box' | 'line';
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  testId?: string;
  triggerTestId?: string;
  children: ReactNode;
}) {
  const box = look === 'box';
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className={cn(box && 'rounded-lg border bg-card')}
      data-testid={testId}
    >
      <CollapsibleTrigger
        className={cn(
          'group/fold flex cursor-pointer items-center gap-2 rounded-lg text-start text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
          box
            ? 'w-full justify-between px-4 py-3 font-medium transition-colors hover:bg-muted/50'
            : 'w-fit py-1 text-link max-md:min-h-11',
        )}
        data-testid={triggerTestId}
      >
        {title}
        <ChevronDownIcon
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-panel-open/fold:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsibleContent
        hiddenUntilFound
        className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none"
      >
        <div className={cn(box && 'px-4 pt-1 pb-4')}>{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}
