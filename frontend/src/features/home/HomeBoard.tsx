import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { formatWeekday } from '@/lib/dates';
import { Chalkboard } from './Chalkboard';

/** The date, as a teacher writes it every morning, and the greeting. */
export function HomeBoard({
  name,
  today,
  writes = false,
  actions,
}: {
  name: string;
  today: string;
  writes?: boolean;
  actions?: ReactNode;
}) {
  const t = useTranslations('home');
  const locale = useLocale();
  return (
    <Chalkboard today={today} writes={writes} actions={actions}>
      <p
        data-testid="home-date"
        className="chalk-date w-fit font-heading text-[1.0625rem] text-chalk-yellow [filter:url(#chalk)] first-letter:uppercase"
      >
        {formatWeekday(today, locale)}
      </p>
      <h1
        data-testid="home-welcome"
        className="chalk-greeting w-fit py-1 font-heading text-[1.75rem] leading-tight font-medium [filter:url(#chalk)] sm:text-[2rem]"
      >
        {t('welcome', { name })}
      </h1>
      <svg
        aria-hidden
        viewBox="0 0 300 10"
        preserveAspectRatio="none"
        className="block h-2.5 w-60 max-w-[70%] overflow-visible fill-none stroke-chalk-pink stroke-3 [filter:url(#chalk)] rtl:-scale-x-100"
      >
        <path
          pathLength={1}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className="chalk-stroke stroke-drawn"
          d="M2 6 C60 2 120 9 180 5 S270 4 298 6"
        />
      </svg>
    </Chalkboard>
  );
}
