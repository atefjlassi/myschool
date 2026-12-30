import type { ReactNode } from 'react';
import { Board, chalkClass } from './Board';

/** Full-page message (forbidden, not found, errors), written on the board, with what to do under it. */
export function StatusPage({
  title,
  description,
  testId,
  children,
}: {
  title: string;
  description: string;
  testId: string;
  children?: ReactNode;
}) {
  return (
    <main
      data-testid={testId}
      className="mx-auto flex min-h-[70vh] w-full max-w-2xl flex-col justify-center gap-6 px-4 py-12"
    >
      <Board className="rounded-xl px-6 pt-10 pb-16 md:px-10 md:pt-14 md:pb-20">
        <h1 className={`text-3xl leading-tight md:text-4xl ${chalkClass}`}>{title}</h1>
        <p className="mt-3 max-w-prose text-base">{description}</p>
      </Board>
      {children && <div className="flex flex-wrap gap-2 max-sm:*:w-full">{children}</div>}
    </main>
  );
}
