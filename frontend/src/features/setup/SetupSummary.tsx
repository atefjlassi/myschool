'use client';

import {
  FileSpreadsheetIcon,
  TriangleAlertIcon,
  UserPlusIcon,
  UsersIcon,
  WalletIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { FormFeedback } from '@/components/FormFeedback';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Link } from '@/i18n/navigation';
import type { finishSetup } from './actions';
import { nameOf } from './catalog-label';
import { missingSteps, stepHref } from './steps';
import type { SetupProgress } from './types';
import { useSetupAction } from './use-setup-action';
import { WizardNav } from './WizardNav';

export type SummaryRow = {
  establishmentId: string;
  yearLabel: string | null;
  levels: number;
  classes: number;
  services: number;
};

/**
 * Last step: what was set up per establishment, the steps still missing (with links), what official
 * documents will need, the next actions and, for the owner, "Terminer la configuration".
 */
export function SetupSummary({
  tenantId,
  progress,
  rows,
  documentGaps,
  isOwner,
  previousHref,
  action,
}: {
  tenantId: string;
  progress: SetupProgress;
  rows: SummaryRow[];
  /** Already translated, e.g. "Raison sociale en arabe". */
  documentGaps: string[];
  isOwner: boolean;
  previousHref?: string | null;
  action: typeof finishSetup;
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const { pending, failure, run } = useSetupAction();
  const missing = missingSteps(progress);
  const nameById = (id: string | null) => {
    const e = progress.establishments.find((p) => p.establishmentId === id);
    return e ? nameOf(e, locale) : null;
  };

  return (
    <div className="flex flex-col gap-6" data-testid="setup-summary">
      <FormFeedback failure={failure} testId="done" />
      {progress.completed ? (
        <p
          role="status"
          data-testid="setup-completed"
          className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-300"
        >
          {t('done.completed')}
        </p>
      ) : (
        missing.length > 0 && (
          <div
            data-testid="setup-missing"
            className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          >
            <p className="font-medium">{t('done.missing', { count: missing.length })}</p>
            <ul className="flex flex-col gap-1">
              {missing.map((ref) => (
                <li key={stepHref(ref)}>
                  <Link
                    href={stepHref(ref)}
                    className="underline"
                    data-testid={`missing-${ref.step}`}
                  >
                    {t(`steps.${ref.step}`)}
                    {ref.establishmentId && (
                      <>
                        {' · '}
                        <bdi>{nameById(ref.establishmentId)}</bdi>
                      </>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )
      )}

      {rows.length > 0 && (
        <Table data-testid="summary-table">
          <TableHeader className="bg-gray-50 dark:bg-white/3">
            <TableRow>
              <TableHead>{t('done.establishment')}</TableHead>
              <TableHead>{t('done.year')}</TableHead>
              <TableHead>{t('done.levels')}</TableHead>
              <TableHead>{t('steps.CLASSES')}</TableHead>
              <TableHead>{t('steps.SERVICES')}</TableHead>
              <TableHead>
                <span className="sr-only">{t('common.actions')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.establishmentId} data-testid="summary-row">
                <TableCell className="font-medium text-gray-800 dark:text-white/90">
                  <bdi>{nameById(row.establishmentId)}</bdi>
                </TableCell>
                <TableCell>
                  <bdi dir="ltr" className="tabular-nums">
                    {row.yearLabel ?? '—'}
                  </bdi>
                </TableCell>
                <TableCell className="tabular-nums">{row.levels}</TableCell>
                <TableCell className="tabular-nums">{row.classes}</TableCell>
                <TableCell className="tabular-nums">{row.services}</TableCell>
                <TableCell className="text-end">
                  <Link
                    href={stepHref({ step: 'ACADEMIC_YEAR', establishmentId: row.establishmentId })}
                    aria-label={`${t('common.edit')} ${nameById(row.establishmentId)}`}
                    className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400"
                  >
                    {t('common.edit')}
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {documentGaps.length > 0 && (
        <div
          data-testid="document-gaps"
          className="flex flex-col gap-1.5 rounded-xl border border-gray-200 p-4 text-sm dark:border-gray-800"
        >
          <p className="flex items-center gap-2 font-medium text-gray-800 dark:text-white/90">
            <TriangleAlertIcon aria-hidden className="size-4 text-amber-600" />
            {t('done.beforePrinting')}
          </p>
          <ul className="list-disc ps-6 text-gray-600 dark:text-gray-400">
            {documentGaps.map((gap) => (
              <li key={gap}>{gap}</li>
            ))}
          </ul>
        </div>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
          {t('done.nextActions')}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          <NextAction
            icon={<FileSpreadsheetIcon aria-hidden className="size-5" />}
            title={t('done.importStudents')}
            text={t('done.importStudentsHelp')}
            href="/students/import"
            testId="next-import-students"
          />
          <NextAction
            icon={<UsersIcon aria-hidden className="size-5" />}
            title={t('done.registerStudent')}
            text={t('done.registerStudentHelp')}
            href="/students/new"
            testId="next-register-student"
          />
          <NextAction
            icon={<WalletIcon aria-hidden className="size-5" />}
            title={t('done.feePlan')}
            text={t('done.feePlanHelp')}
            href="/fee-plan"
            testId="next-fee-plan"
          />
          <NextAction
            icon={<UserPlusIcon aria-hidden className="size-5" />}
            title={t('done.inviteStaff')}
            text={t('done.inviteStaffHelp')}
            soon={t('common.soon')}
            testId="next-invite-staff"
          />
        </ul>
      </section>

      {isOwner && missing.length > 0 && !progress.completed ? (
        // Finishing would be refused: go on with the first step left.
        <div className="flex justify-end border-t border-gray-200 pt-4 dark:border-gray-800">
          <Link
            href={stepHref(missing[0])}
            className={buttonVariants({ className: 'h-11' })}
            data-testid="setup-continue"
          >
            {t('resume.action')}
          </Link>
        </div>
      ) : isOwner && !progress.completed ? (
        <WizardNav
          mode="wizard"
          previousHref={previousHref}
          pending={pending}
          nextLabel={t('done.finish')}
          onNext={() => run(() => action({ tenantId }))}
        />
      ) : (
        <div className="flex justify-end border-t border-gray-200 pt-4 dark:border-gray-800">
          <Link href="/" className={buttonVariants({ className: 'h-11' })} data-testid="setup-home">
            {t('done.home')}
          </Link>
        </div>
      )}
    </div>
  );
}

function NextAction({
  icon,
  title,
  text,
  href,
  soon,
  testId,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
  href?: string;
  /** Not built yet: shown with this label and not clickable. */
  soon?: string;
  testId: string;
}) {
  const body = (
    <>
      {icon}
      <span className="flex min-w-0 flex-col">
        <span className="font-medium">{title}</span>
        <span className="text-gray-600 dark:text-gray-400">{text}</span>
      </span>
    </>
  );
  const shape =
    'flex h-full items-start gap-3 rounded-xl border border-gray-200 p-4 text-sm dark:border-gray-800';
  return (
    <li>
      {href ? (
        <Link
          href={href}
          data-testid={testId}
          className={`${shape} text-brand-600 hover:bg-gray-50 dark:text-brand-400 dark:hover:bg-white/3`}
        >
          {body}
        </Link>
      ) : (
        <div
          aria-disabled="true"
          data-testid={testId}
          className={`${shape} flex-wrap text-gray-600 dark:text-gray-400`}
        >
          {body}
          <Badge color="light" size="sm">
            {soon}
          </Badge>
        </div>
      )}
    </li>
  );
}
