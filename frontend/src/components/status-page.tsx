import type { ReactNode } from 'react';

/** Full-page message (forbidden, not found, errors): centred, mobile-friendly. */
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
      className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 py-12 text-center"
    >
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="max-w-md text-muted-foreground">{description}</p>
      {children && <div className="flex flex-wrap justify-center gap-3">{children}</div>}
    </main>
  );
}
