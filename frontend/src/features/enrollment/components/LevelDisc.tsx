import { tint } from '@/lib/tint';
import { cn } from '@/lib/utils';
import { levelHue } from '../level-hue';

/** A sticker in the colour of the level, or an empty ring without a level. The text beside it says the same. */
export function LevelDisc({
  level,
  children,
  large = false,
  className,
}: {
  /** Short code of the level. */
  level?: string | null;
  children: string;
  large?: boolean;
  className?: string;
}) {
  const hue = levelHue(level);
  return (
    <span
      aria-hidden
      data-testid="level-disc"
      style={hue === null ? undefined : tint(hue)}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full leading-none font-semibold',
        large ? 'size-16 animate-stick text-[1.375rem]' : 'size-9 text-[0.8125rem]',
        hue === null
          ? 'border-[1.5px] border-input text-muted-foreground'
          : 'bg-tint text-tint-foreground',
        className,
      )}
    >
      {children}
    </span>
  );
}
