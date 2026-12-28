'use client';

import { FileSpreadsheetIcon, UserPlusIcon, UsersIcon, WalletIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { FormFeedback } from '@/components/FormFeedback';
import { Notice } from '@/components/Notice';
import { TableFrame } from '@/components/TableFrame';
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
        <Notice tone="success" role="status" testId="setup-completed">
          {t('done.completed')}
        </Notice>
      ) : (
        missing.length > 0 && (
          <Notice
            tone="warning"
            testId="setup-missing"
            title={t('done.missing', { count: missing.length })}
          >
            <ul className="flex flex-col gap-1">
              {missing.map((ref) => (
                <li key={stepHref(ref)}>
                  <Link href={stepHref(ref)} data-testid={`missing-${ref.step}`}>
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
          </Notice>
        )
      )}

      {rows.length > 0 && (
        <TableFrame>
          <Table data-testid="summary-table">
            <TableHeader>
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
                  <TableCell className="font-medium">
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
                      href={stepHref({
                        step: 'ACADEMIC_YEAR',
                        establishmentId: row.establishmentId,
                      })}
                      aria-label={`${t('common.edit')} ${nameById(row.establishmentId)}`}
                      className="font-medium text-link"
                    >
                      {t('common.edit')}
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableFrame>
      )}

      {documentGaps.length > 0 && (
        <Notice tone="warning" testId="document-gaps" title={t('done.beforePrinting')}>
          <ul className="list-disc ps-4">
            {documentGaps.map((gap) => (
              <li key={gap}>{gap}</li>
            ))}
          </ul>
        </Notice>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-medium">{t('done.nextActions')}</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          <NextAction
            icon={<FileSpreadsheetIcon aria-hidden className="size-5 shrink-0" />}
            title={t('done.importStudents')}
            text={t('done.importStudentsHelp')}
            href="/students/import"
            testId="next-import-students"
          />
          <NextAction
            icon={<UsersIcon aria-hidden className="size-5 shrink-0" />}
            title={t('done.registerStudent')}
            text={t('done.registerStudentHelp')}
            href="/students/new"
            testId="next-register-student"
          />
          <NextAction
            icon={<WalletIcon aria-hidden className="size-5 shrink-0" />}
            title={t('done.feePlan')}
            text={t('done.feePlanHelp')}
            href="/fee-plan"
            testId="next-fee-plan"
          />
          <NextAction
            icon={<UserPlusIcon aria-hidden className="size-5 shrink-0" />}
            title={t('done.inviteStaff')}
            text={t('done.inviteStaffHelp')}
            soon={t('common.soon')}
            testId="next-invite-staff"
          />
        </ul>
      </section>

      {isOwner && missing.length > 0 && !progress.completed ? (
        // Finishing would be refused: go on with the first step left.
        <div className="flex justify-end border-t pt-4">
          <Link
            href={stepHref(missing[0])}
            className={buttonVariants()}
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
        <div className="flex justify-end border-t pt-4">
          <Link href="/" className={buttonVariants()} data-testid="setup-home">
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
        <span className="text-muted-foreground">{text}</span>
      </span>
    </>
  );
  const shape = 'flex h-full items-start gap-3 rounded-lg border p-3 text-sm';
  return (
    <li>
      {href ? (
        <Link href={href} data-testid={testId} className={`${shape} hover:bg-muted/50`}>
          {body}
        </Link>
      ) : (
        <div
          aria-disabled="true"
          data-testid={testId}
          className={`${shape} flex-wrap text-muted-foreground`}
        >
          {body}
          <Badge variant="outline">{soon}</Badge>
        </div>
      )}
    </li>
  );
}
