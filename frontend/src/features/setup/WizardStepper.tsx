'use client';

import { CheckIcon, ChevronRightIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { nameOf } from './catalog-label';
import type { StepperGroup } from './steps';

/**
 * Wizard stepper (design §8.2): every step is a link (later steps may be visited), marked
 * completed / current (`aria-current="step"`) / pending. A horizontal strip on small screens, a
 * vertical list from `lg`. The current step comes from the URL.
 */
export function WizardStepper({ groups }: { groups: StepperGroup[] }) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const pathname = usePathname();
  return (
    <nav aria-label={t('stepper.label')} data-testid="wizard-stepper">
      <ol className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:gap-4 lg:overflow-visible lg:pb-0">
        {groups.map((group) => (
          <li
            key={group.key}
            className="flex shrink-0 items-center gap-2 lg:flex-col lg:items-stretch"
          >
            {group.establishment && (
              <span
                className="hidden text-xs font-semibold tracking-wide text-gray-500 uppercase lg:block dark:text-gray-400"
                data-testid={`stepper-establishment-${group.key}`}
              >
                {nameOf(group.establishment, locale)}
              </span>
            )}
            <ol className="flex gap-2 lg:flex-col lg:gap-1">
              {group.items.map((item) => {
                const current = pathname === item.href;
                return (
                  <li key={item.href} className="flex shrink-0 items-center">
                    <Link
                      href={item.href}
                      aria-current={current ? 'step' : undefined}
                      data-testid={`step-${item.step}${item.establishmentId ? `-${item.establishmentId}` : ''}`}
                      data-state={current ? 'current' : item.completed ? 'completed' : 'pending'}
                      className={cn(
                        'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors',
                        current
                          ? 'bg-brand-50 font-medium text-brand-600 dark:bg-brand-500/15 dark:text-brand-400'
                          : 'text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5',
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'flex size-5 items-center justify-center rounded-full border text-xs',
                          item.completed
                            ? 'border-green-500 bg-green-500 text-white'
                            : current
                              ? 'border-brand-500 text-brand-500'
                              : 'border-gray-300 dark:border-gray-700',
                        )}
                      >
                        {item.completed && <CheckIcon className="size-3" />}
                      </span>
                      <span>{t(`steps.${item.step}`)}</span>
                      {item.completed && (
                        <span className="sr-only">({t('stepper.completed')})</span>
                      )}
                    </Link>
                    <ChevronRightIcon
                      aria-hidden
                      className="size-4 text-gray-300 lg:hidden rtl:rotate-180 dark:text-gray-700"
                    />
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
