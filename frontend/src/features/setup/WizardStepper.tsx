'use client';

import { CheckIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { nameOf } from './catalog-label';
import type { StepperGroup } from './steps';

/**
 * Numbered steps grouped by organization and establishment: every step is a link (later steps may
 * be visited), marked completed / current (`aria-current="step"`) / pending from the URL.
 */
export function WizardStepper({ groups }: { groups: StepperGroup[] }) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const pathname = usePathname();
  return (
    <nav aria-label={t('stepper.label')} data-testid="wizard-stepper">
      <ol className="flex flex-col gap-3.5">
        {groups.map((group) => (
          <li key={group.key} className="flex flex-col gap-1">
            {group.key !== 'done' && (
              <span
                className="px-2.5 text-xs font-medium text-gray-600 dark:text-gray-400"
                data-testid={`stepper-establishment-${group.key}`}
              >
                {group.establishment ? nameOf(group.establishment, locale) : t('stepper.group')}
              </span>
            )}
            <ol className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const current = pathname === item.href;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={current ? 'step' : undefined}
                      data-testid={`step-${item.step}${item.establishmentId ? `-${item.establishmentId}` : ''}`}
                      data-state={current ? 'current' : item.completed ? 'completed' : 'pending'}
                      className={cn(
                        'flex min-h-11 items-center gap-2.5 rounded-lg px-2.5 text-sm outline-none focus-visible:shadow-focus-ring lg:min-h-9',
                        current
                          ? 'bg-brand-50 font-medium text-brand-600 dark:bg-brand-500/15 dark:text-brand-400'
                          : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/5',
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] tabular-nums',
                          item.completed
                            ? 'border-green-700 bg-green-700 text-white'
                            : current
                              ? 'border-brand-500 text-brand-600 dark:text-brand-400'
                              : 'border-gray-300 text-gray-600 dark:border-gray-700 dark:text-gray-400',
                        )}
                      >
                        {item.completed ? <CheckIcon className="size-3" /> : item.number}
                      </span>
                      <span>{t(`steps.${item.step}`)}</span>
                      {item.completed && (
                        <span className="sr-only">({t('stepper.completed')})</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ol>
          </li>
        ))}
      </ol>
    </nav>
  );
}
