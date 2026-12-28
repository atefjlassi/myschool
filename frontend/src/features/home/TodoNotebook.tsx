import { CircleCheckIcon, FileWarningIcon, type LucideIcon, UserRoundXIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { GapBadges, PersonName } from '@/features/students/components/bits';
import type { StudentListItem } from '@/features/students/types';
import { Link } from '@/i18n/navigation';

/** What waits for the office, on a notebook page with its red margin. */
export function TodoNotebook({
  withoutClass,
  incomplete,
  examples,
  canWrite,
}: {
  withoutClass: number;
  incomplete: number;
  /** The first incomplete files, by name. */
  examples: StudentListItem[];
  canWrite: boolean;
}) {
  const t = useTranslations('home');
  const total = withoutClass + incomplete;
  return (
    <Card
      data-testid="home-incomplete"
      className="relative min-w-0 before:absolute before:inset-y-0 before:start-16 before:w-px before:bg-notebook-margin"
    >
      <CardHeader className="ps-20">
        <CardTitle className="flex items-center gap-2">
          <h2>{t('todo')}</h2>
          {total > 0 && <Badge className="tabular-nums">{total}</Badge>}
        </CardTitle>
      </CardHeader>
      {total === 0 ? (
        <CardContent className="flex items-center gap-2 ps-20 text-success">
          <CircleCheckIcon aria-hidden className="size-5 shrink-0" />
          <p>{t('todoNone')}</p>
        </CardContent>
      ) : (
        <ul>
          {withoutClass > 0 && (
            <Todo
              icon={UserRoundXIcon}
              text={t.rich('withoutClass', { count: withoutClass, n: count('without-class') })}
              href="/classes"
              link={canWrite ? t('withoutClassLink') : t('withoutClassSee')}
            />
          )}
          {incomplete > 0 && (
            <Todo
              icon={FileWarningIcon}
              text={t.rich('incomplete', { count: incomplete, n: count('incomplete') })}
              href="/students?status=INCOMPLETE"
              link={t('incompleteLink')}
            >
              <ul className="flex flex-col gap-2">
                {examples.map((s) => (
                  <li key={s.id} data-testid="home-incomplete-row">
                    <Link
                      href={`/students/${s.id}`}
                      prefetch={false}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      <PersonName names={s} context="table" />
                    </Link>
                    <GapBadges gaps={s.documentGaps} />
                  </li>
                ))}
              </ul>
            </Todo>
          )}
        </ul>
      )}
    </Card>
  );
}

const count = (testId: string) =>
  function Count(chunks: ReactNode) {
    return (
      <span className="tabular-nums" data-testid={`home-count-${testId}`}>
        {chunks}
      </span>
    );
  };

function Todo({
  icon: Icon,
  text,
  href,
  link,
  children,
}: {
  icon: LucideIcon;
  text: ReactNode;
  href: string;
  link: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex items-start gap-7 border-t border-notebook-rule p-4 first:border-t-0 first:pt-0 last:pb-0">
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-warning-ground text-warning"
      >
        <Icon className="size-4.5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-44 flex-col gap-2.5 pt-1.5">
          <p className="text-base font-medium">{text}</p>
          {children}
        </div>
        <Link href={href} className={buttonVariants({ variant: 'secondary' })}>
          {link}
        </Link>
      </div>
    </li>
  );
}
