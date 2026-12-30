import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** A blackboard with its ledge and its chalks. Text on it is `text-chalk`, titles add `chalkClass`. */
export function Board({ className, children, ...props }: ComponentProps<'section'>) {
  return (
    <section
      className={cn(
        'relative overflow-hidden bg-board pb-3 text-chalk [--ring:var(--chalk-yellow)]',
        className,
      )}
      {...props}
    >
      <ChalkFilter />
      {children}
      <Ledge />
    </section>
  );
}

/** Written with chalk. Only on a `Board`. */
export const chalkClass = 'font-heading text-chalk [filter:url(#chalk)]';

/** Grain and uneven edges, for `[filter:url(#chalk)]`. */
function ChalkFilter() {
  return (
    <svg aria-hidden className="absolute size-0">
      <filter id="chalk" x="-2%" y="-5%" width="104%" height="110%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.9"
          numOctaves="2"
          seed="4"
          result="noise"
        />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="0.9" result="rough" />
        <feColorMatrix
          in="noise"
          type="matrix"
          values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 2.15"
          result="grain"
        />
        <feComposite in="rough" in2="grain" operator="in" />
      </filter>
    </svg>
  );
}

function Ledge() {
  return (
    <div
      aria-hidden
      className="absolute inset-x-0 bottom-0 h-3 border-t-2 border-ledge-edge bg-ledge"
    >
      <div className="absolute start-6 bottom-full mb-0.5 flex items-end gap-2">
        <span className="h-1.5 w-8 rounded-xs bg-chalk" />
        <span className="h-1.5 w-6 rounded-xs bg-chalk-yellow" />
        <span className="h-1.5 w-7 rounded-xs bg-chalk-pink" />
        <span className="h-2.5 w-10 rounded-sm bg-chalk-blue max-sm:hidden" />
      </div>
    </div>
  );
}
