import type { ComponentProps } from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

const LOOK = {
  /** Short choices side by side. */
  chip: 'min-h-8 rounded-lg border bg-card px-3',
  /** One choice per line, with more to read than its name. */
  card: 'min-h-11 gap-3 rounded-lg border bg-card px-3 py-2',
  /** Line of a list that has its own border. */
  row: 'min-h-10 gap-3 px-3 py-2',
  plain: 'min-h-8',
};

/**
 * Label around a `Checkbox` or a `RadioGroupItem`. Give the control a `name`: without one, its hidden
 * input sits at the top of the dialog, and a click on the label scrolls there.
 */
export function ChoiceLabel({
  look = 'card',
  className,
  ...props
}: { look?: keyof typeof LOOK } & ComponentProps<typeof Label>) {
  return (
    <Label
      className={cn(
        'relative cursor-pointer leading-normal font-normal has-data-disabled:cursor-not-allowed has-data-disabled:opacity-50 max-md:min-h-11',
        look !== 'plain' && 'transition-colors hover:bg-muted/50 has-data-checked:bg-accent',
        (look === 'chip' || look === 'card') && 'has-data-checked:border-primary',
        LOOK[look],
        className,
      )}
      {...props}
    />
  );
}
