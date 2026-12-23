import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { planHref } from '@/features/fees/plan';
import type { FeeTodo } from '@/features/fees/types';
import { Link } from '@/i18n/navigation';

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
              <Badge color="warning" size="sm" data-testid="home-fee-reviews-count">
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
    <section
      data-testid={testId}
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-theme-xs sm:p-5 dark:border-gray-800 dark:bg-white/3"
    >
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold text-gray-800 dark:text-white/90">
          {title}
        </h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">{text}</p>
      </div>
      <Link
        href={href}
        className={buttonVariants({
          variant: primary ? 'default' : 'outline',
          className: 'h-11 max-sm:w-full',
        })}
      >
        {link}
      </Link>
    </section>
  );
}
