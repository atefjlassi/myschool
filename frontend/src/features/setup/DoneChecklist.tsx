'use client';

import { CheckIcon, CircleIcon, FileSpreadsheetIcon, UserPlusIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import type { finishSetup } from './actions';
import { nameOf } from './catalog-label';
import { FormFeedback } from '@/components/FormFeedback';
import { missingSteps, stepperGroups } from './steps';
import type { SetupProgress } from './types';
import { useSetupAction } from './use-setup-action';

/**
 * Step 7 (design §8.4): every step with its status (missing ones link to their page), the next
 * actions (staff invitations F-107 and student import F-109, not built yet) and, for the owner,
 * "Terminer" (`DONE`; `setup.incomplete` points at the missing steps).
 */
export function DoneChecklist({
  tenantId,
  progress,
  isOwner,
  action,
}: {
  tenantId: string;
  progress: SetupProgress;
  isOwner: boolean;
  action: typeof finishSetup;
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const { pending, failure, run } = useSetupAction();
  const missing = missingSteps(progress);
  const groups = stepperGroups(progress).filter((g) => g.key !== 'done');

  return (
    <div className="flex flex-col gap-6" data-testid="done-checklist">
      <FormFeedback failure={failure} testId="done" />
      {progress.completed ? (
        <p
          role="status"
          data-testid="setup-completed"
          className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-700 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-400"
        >
          {t('done.completed')}
        </p>
      ) : missing.length > 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400" data-testid="setup-missing">
          {t('done.missing', { count: missing.length })}
        </p>
      ) : (
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('done.ready')}</p>
      )}

      <ul className="flex flex-col gap-4">
        {groups.map((group) => (
          <li key={group.key} className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-gray-800 dark:text-white/90">
              {group.establishment ? nameOf(group.establishment, locale) : t('done.organization')}
            </span>
            <ul className="flex flex-col gap-1">
              {group.items.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    data-testid={`done-step-${item.step}`}
                    data-state={item.completed ? 'completed' : 'missing'}
                    className={cn(
                      'flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-gray-100 dark:hover:bg-white/5',
                      item.completed
                        ? 'text-gray-600 dark:text-gray-400'
                        : 'font-medium text-amber-700 dark:text-amber-400',
                    )}
                  >
                    {item.completed ? (
                      <CheckIcon className="size-4 text-green-500" />
                    ) : (
                      <CircleIcon className="size-4" />
                    )}
                    {t(`steps.${item.step}`)}
                    <span className="sr-only">
                      ({item.completed ? t('stepper.completed') : t('done.todo')})
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
          {t('done.nextActions')}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div
            aria-disabled="true"
            data-testid="next-invite-staff"
            className="flex items-center gap-3 rounded-xl border border-gray-200 p-4 text-gray-500 dark:border-gray-800"
          >
            <UserPlusIcon className="size-5" />
            <span className="flex-1 text-sm">{t('done.inviteStaff')}</span>
            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs dark:bg-white/5">
              {t('common.soon')}
            </span>
          </div>
          <div
            aria-disabled="true"
            data-testid="next-import-students"
            className="flex items-center gap-3 rounded-xl border border-gray-200 p-4 text-gray-500 dark:border-gray-800"
          >
            <FileSpreadsheetIcon className="size-5" />
            <span className="flex-1 text-sm">{t('done.importStudents')}</span>
            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs dark:bg-white/5">
              {t('common.soon')}
            </span>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap justify-end gap-2 border-t border-gray-200 pt-4 dark:border-gray-800">
        {isOwner && !progress.completed ? (
          <Button
            onClick={() => run(() => action({ tenantId }))}
            disabled={pending}
            data-testid="setup-finish"
          >
            {pending ? t('common.saving') : t('done.finish')}
          </Button>
        ) : (
          <Link href="/" className={buttonVariants()} data-testid="setup-home">
            {t('done.home')}
          </Link>
        )}
      </div>
    </div>
  );
}
