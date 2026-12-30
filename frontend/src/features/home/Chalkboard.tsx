'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { Board } from '@/components/Board';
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
    <Board
      data-testid="home-board"
      data-play={playing ? '' : undefined}
      className="@container rounded-xl"
    >
      <div className="flex flex-col gap-4 px-5 pt-5 pb-7 @3xl:flex-row @3xl:items-center @3xl:justify-between @3xl:gap-10 @3xl:px-7">
        <div className="min-w-0">{children}</div>
        {actions && <div className="min-w-0 @3xl:max-w-xl @3xl:flex-1">{actions}</div>}
      </div>
    </Board>
  );
}
