'use client';

import { ChevronLeftIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { PageTitle } from '@/components/PageTitle';
import { WarningCallout } from '@/components/WarningCallout';
import { Button, buttonVariants } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { useHydrated } from '@/components/use-hydrated';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { label } from '@/features/setup/catalog-label';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { Card } from '@/features/students/components/bits';
import { displayName } from '@/features/students/names';
import { Link } from '@/i18n/navigation';
import { formatPlainDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import type { activatePlan } from '../actions';
import { monthName, planHref } from '../plan';
import type { ActivationPreview, FeePlan, PlanLevel, PlanRef, PlanService } from '../types';
import { feeName } from './bits';
import { Note } from './FeePlanView';

type Late = 'START' | 'MONTH' | 'EACH';

function BackLink({ planRef }: { planRef: PlanRef }) {
  const t = useTranslations('feePlan.activate');
  return (
    <Link
      href={planHref(planRef)}
      className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-medium text-brand-600 hover:underline dark:text-brand-400"
      data-testid="activate-back"
    >
      <ChevronLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
      {t('back')}
    </Link>
  );
}

/** SECRETARY and ACCOUNTANT read the prices; they do not activate them. */
export function ActivationRestricted({ planRef }: { planRef: PlanRef }) {
  const t = useTranslations('feePlan.activate');
  return (
    <div className="flex flex-col gap-4">
      <BackLink planRef={planRef} />
      <p
        data-testid="activate-restricted"
        className="rounded-2xl border border-dashed border-gray-300 p-8 text-center text-sm dark:border-gray-700"
      >
        {t('restricted')}
      </p>
    </div>
  );
}

/** After the activation, or when somebody else did it. */
export function ActivationDone({
  planRef,
  students,
}: {
  planRef: PlanRef;
  /** `null`: activated earlier. */
  students: number | null;
}) {
  const t = useTranslations('feePlan.activate');
  return (
    <div className="flex flex-col gap-4">
      <BackLink planRef={planRef} />
      <section
        data-testid="activate-done"
        className="flex flex-col items-center gap-4 rounded-2xl border border-gray-200 bg-white p-8 text-center dark:border-gray-800 dark:bg-white/3"
      >
        <PageTitle focusKey="done">{t('doneTitle')}</PageTitle>
        {students !== null && (
          <p role="status" className="text-sm">
            {t('done', { n: students })}
          </p>
        )}
        <div className="flex w-full flex-col justify-center gap-2 sm:flex-row">
          <Link href="/students" className={buttonVariants({ className: 'h-11' })}>
            {t('seeStudents')}
          </Link>
          <Link
            href={planHref(planRef)}
            className={buttonVariants({ variant: 'outline', className: 'h-11' })}
          >
            {t('seePlan')}
          </Link>
        </div>
      </section>
    </div>
  );
}

/**
 * "Vérifier et activer" (F-104 AC-6, AC-7, AC-13; design screen 2): what is missing, the totals, the
 * students enrolled late, then every installment or none.
 */
export function ActivationView({
  planRef,
  plan,
  preview,
  levels,
  services,
  months,
  subtitle,
  action,
}: {
  planRef: PlanRef;
  plan: FeePlan;
  preview: ActivationPreview;
  levels: PlanLevel[];
  /** Active services: one can have subscribers without being in the plan. */
  services: PlanService[];
  months: string[];
  /** Establishment and school year. */
  subtitle: ReactNode;
  action: typeof activatePlan;
}) {
  const t = useTranslations('feePlan.activate');
  const tp = useTranslations('feePlan');
  const locale = useLocale();
  const hydrated = useHydrated();
  const [late, setLate] = useState<Late>('START');
  /** Months chosen one by one; the others keep the billing start. */
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const { pending, failure, run } = useSetupAction();
  const start = plan.billingStartMonth;
  const startName = monthName(start, locale, false);
  const billed = months.filter((m) => m >= start);
  const stats = [
    { key: 'students', value: String(preview.students) },
    { key: 'total', value: formatMoney(preview.total, locale) },
    {
      key: 'discounts',
      value: formatMoney(
        /^0+\.000$/.test(preview.discounts) ? preview.discounts : `-${preview.discounts}`,
        locale,
      ),
    },
    { key: 'toPay', value: formatMoney(preview.toPay, locale) },
  ] as const;

  const activate = () =>
    run(() =>
      action(planRef, {
        version: plan.version,
        lateStudents: late === 'MONTH' ? 'ENROLLMENT_MONTH' : 'BILLING_START',
        firstMonths:
          late === 'EACH'
            ? preview.lateStudents.flatMap(({ student }) => {
                const month = chosen[student.id];
                return month && month !== start ? [{ studentId: student.id, month }] : [];
              })
            : [],
        students: preview.students,
      }),
    );

  return (
    <div className="flex flex-col gap-5" data-testid="activate-page">
      <div className="flex flex-col">
        <BackLink planRef={planRef} />
        <div className="page-banner">
          <PageTitle testId="activate-title">{tp('review')}</PageTitle>
          <p className="text-sm">{subtitle}</p>
        </div>
      </div>

      {preview.missingPrices.length > 0 ? (
        <div
          role="alert"
          data-testid="activate-missing"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400"
        >
          <div className="flex flex-col gap-1">
            <p className="font-semibold">{t('missingTitle')}</p>
            <ul className="flex flex-col gap-1">
              {preview.missingPrices.map((m) => {
                const level = levels.find((l) => l.id === m.offeredLevelId);
                const service =
                  services.find((s) => s.id === m.schoolServiceId) ??
                  plan.fees.find((f) => f.schoolServiceId === m.schoolServiceId);
                return (
                  <li key={m.offeredLevelId ?? m.schoolServiceId}>
                    {m.offeredLevelId
                      ? t('missingLevel', {
                          level: level ? label(level, locale) : '?',
                          n: m.students,
                        })
                      : t('missingService', {
                          service: service ? feeName(service, locale) : '?',
                          n: m.students,
                        })}
                  </li>
                );
              })}
            </ul>
          </div>
          <Link
            href={planHref(planRef)}
            className={buttonVariants({ variant: 'outline', className: 'h-11' })}
          >
            {t('fix')}
          </Link>
        </div>
      ) : (
        <Note testId="activate-complete">{t('complete')}</Note>
      )}

      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ key, value }) => (
          <div
            key={key}
            className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/3"
          >
            <dt className="text-sm text-gray-600 dark:text-gray-400">{t(key)}</dt>
            <dd
              className="text-lg font-semibold whitespace-nowrap text-gray-800 tabular-nums dark:text-white/90"
              data-testid={`activate-${key}`}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {preview.registrationFeeSkipped && <Note testId="activate-skipped">{t('skipped')}</Note>}

      {preview.lateStudents.length > 0 && (
        <Card
          title={t('lateTitle', { month: startName, n: preview.lateStudents.length })}
          testId="activate-late"
        >
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-2 text-sm text-gray-600 dark:text-gray-400">
              {t('lateHelp')}
            </legend>
            {(
              [
                ['START', t('lateStart', { month: startName })],
                ['MONTH', t('lateMonth')],
                ['EACH', t('lateEach')],
              ] as const
            ).map(([value, text]) => (
              <label
                key={value}
                className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
              >
                <input
                  type="radio"
                  name="late"
                  checked={late === value}
                  onChange={() => setLate(value)}
                  data-testid={`late-${value}`}
                />
                {text}
              </label>
            ))}
          </fieldset>
          <ul className="flex max-h-96 flex-col divide-y divide-gray-100 overflow-y-auto border-t border-gray-100 dark:divide-gray-800 dark:border-gray-800">
            {preview.lateStudents.map(({ student, enrolledOn }) => {
              const name = displayName(student, locale).text;
              return (
                <li
                  key={student.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 text-sm"
                  data-testid="late-student"
                >
                  <span className="flex min-w-0 flex-col">
                    <bdi className="font-medium text-gray-800 dark:text-white/90">{name}</bdi>
                    <span className="text-gray-600 dark:text-gray-400">
                      {student.className && (
                        <>
                          <bdi>{student.className}</bdi> ·{' '}
                        </>
                      )}
                      {t('enrolledOn', { date: formatPlainDate(enrolledOn, locale) })}
                    </span>
                  </span>
                  {late === 'EACH' && (
                    <NativeSelect
                      className="w-full sm:w-52"
                      aria-label={t('lateFrom', { name })}
                      value={chosen[student.id] ?? start}
                      onChange={(e) => setChosen((c) => ({ ...c, [student.id]: e.target.value }))}
                      data-testid="late-month"
                    >
                      {billed.map((m) => (
                        <option key={m} value={m}>
                          {monthName(m, locale)}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {preview.canActivate && <WarningCallout>{t('final')}</WarningCallout>}
      <ActionErrorMessage
        code={failure?.code ?? (failure ? 'request.invalid' : undefined)}
        testId="activate-error"
      />
      <p role="status" className="text-sm empty:hidden">
        {pending && t('pending')}
      </p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link
          href={planHref(planRef)}
          className={buttonVariants({ variant: 'outline', className: 'h-11' })}
        >
          {tp('actions.back')}
        </Link>
        <Button
          className="h-11"
          disabled={!hydrated || pending || !preview.canActivate}
          onClick={activate}
          data-testid="activate-save"
        >
          {t('confirm')}
        </Button>
      </div>
    </div>
  );
}
