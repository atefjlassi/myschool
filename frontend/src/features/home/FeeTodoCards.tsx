import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { planHref } from '@/features/fees/plan';
import type { FeeTodo } from '@/features/fees/types';
import { Link } from '@/i18n/navigation';
import { Card, CardContent } from '@/components/ui/card';

/** Home of OWNER and DIRECTOR (F-104 AC-30, screen 7): plans to activate, fees to verify. */
export function FeeTodoCards({
  todo,
  showEstablishment,
}: {
  todo: FeeTodo;
  showEstablishment: boolean;
}) {
  const t = useTranslations('home');
  return (
    <>
      {todo.drafts.map((d) => (
        <TodoCard
          key={d.establishmentId}
          testId="home-fee-plan"
          title={t('fees.activateTitle', { year: `\u2066${d.year}\u2069` })}
          text={
            <>
              {showEstablishment && <>{d.establishment} · </>}
              {t('fees.activateBody', { n: d.students })}
            </>
          }
          href={planHref(d)}
          link={t('fees.open')}
          primary
        />
      ))}
      {todo.reviews > 0 && (
        <TodoCard
          testId="home-fee-reviews"
          title={
            <>
              {t('fees.reviewTitle')}{' '}
              <Badge variant="warning" data-testid="home-fee-reviews-count">
                {todo.reviews}
              </Badge>
            </>
          }
          text={t('fees.reviewBody')}
          href="/fee-reviews"
          link={t('fees.see')}
        />
      )}
    </>
  );
}

function TodoCard({
  testId,
  title,
  text,
  href,
  link,
  primary = false,
}: {
  testId: string;
  title: ReactNode;
  text: ReactNode;
  href: string;
  link: string;
  primary?: boolean;
}) {
  return (
    <Card data-testid={testId}>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-medium">{title}</h2>
          <p className="text-muted-foreground">{text}</p>
        </div>
        <Link
          href={href}
          className={buttonVariants({
            variant: primary ? 'default' : 'outline',
            className: 'max-sm:w-full',
          })}
        >
          {link}
        </Link>
      </CardContent>
    </Card>
  );
}
