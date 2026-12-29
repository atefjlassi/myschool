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
      <ol className="flex flex-col gap-4">
        {groups.map((group) => (
          <li key={group.key} className="flex flex-col gap-1">
            {group.key !== 'done' && (
              <span
                className="px-2 text-xs font-medium text-sidebar-foreground"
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
                        'flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 focus-visible:ring-sidebar-ring lg:min-h-9',
                        current &&
                          'bg-background font-semibold text-foreground hover:bg-background hover:text-foreground',
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs tabular-nums',
                          item.completed
                            ? current
                              ? 'border-success bg-success text-background'
                              : 'border-chalk bg-chalk text-board'
                            : current
                              ? 'border-primary text-primary'
                              : 'border-sidebar-foreground/50',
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
