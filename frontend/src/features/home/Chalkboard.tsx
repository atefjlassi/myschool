'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { boardSeen, rememberBoard } from './board-cookie';

/**
 * The blackboard at the top of the home page. With `writes` its chalk writes itself, once a day. The cookie is
 * read again here because the Back button can bring back a page the server made before the first visit.
 */
export function Chalkboard({
  today,
  writes,
  actions,
  children,
}: {
  today: string;
  writes: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [playing] = useState(
    () => writes && !(typeof document !== 'undefined' && boardSeen(today)),
  );
  useEffect(() => rememberBoard(today), [today]);
  return (
    <section
      data-testid="home-board"
      data-play={playing ? '' : undefined}
      className="@container relative overflow-hidden rounded-xl bg-board pb-3 text-chalk [--ring:var(--chalk-yellow)]"
    >
      <ChalkFilter />
      <div className="flex flex-col gap-4 px-5 pt-5 pb-7 @3xl:flex-row @3xl:items-center @3xl:justify-between @3xl:gap-10 @3xl:px-7">
        <div className="min-w-0">{children}</div>
        {actions && <div className="min-w-0 @3xl:max-w-xl @3xl:flex-1">{actions}</div>}
      </div>
      <Ledge />
    </section>
  );
}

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
