'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Notice } from '@/components/Notice';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { PageHeader } from '@/components/PageHeader';
import { PageTitle } from '@/components/PageTitle';
import { SectionCard } from '@/components/SectionCard';
import { WarningCallout } from '@/components/WarningCallout';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useHydrated } from '@/components/use-hydrated';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { label } from '@/features/setup/catalog-label';
import { useSetupAction } from '@/features/setup/use-setup-action';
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

function Trail({ planRef, current }: { planRef: PlanRef; current: string }) {
  const t = useTranslations('feePlan.activate');
  return (
    <PageBreadcrumb
      parents={[{ href: planHref(planRef), label: t('back'), testId: 'activate-back' }]}
      current={current}
    />
  );
}

/** SECRETARY and ACCOUNTANT read the prices; they do not activate them. */
export function ActivationRestricted({ planRef }: { planRef: PlanRef }) {
  const tp = useTranslations('feePlan');
  return (
    <div className="flex flex-col gap-6">
      <Trail planRef={planRef} current={tp('review')} />
      <EmptyState
        testId="activate-restricted"
        className="border"
        title={tp('activate.restricted')}
      />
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
    <div className="flex flex-col gap-6">
      <Trail planRef={planRef} current={t('doneTitle')} />
      <Card data-testid="activate-done">
        <CardContent className="flex flex-col items-center gap-4 py-4 text-center">
          <PageTitle focusKey="done">{t('doneTitle')}</PageTitle>
          {students !== null && <p role="status">{t('done', { n: students })}</p>}
          <div className="flex w-full flex-col justify-center gap-2 sm:flex-row">
            <Link href="/students" className={buttonVariants()}>
              {t('seeStudents')}
            </Link>
            <Link href={planHref(planRef)} className={buttonVariants({ variant: 'outline' })}>
              {t('seePlan')}
            </Link>
          </div>
        </CardContent>
      </Card>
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
    <div className="flex flex-col gap-6" data-testid="activate-page">
      <Trail planRef={planRef} current={tp('review')} />
      <PageHeader>
        <PageTitle testId="activate-title">{tp('review')}</PageTitle>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </PageHeader>

      {preview.missingPrices.length > 0 ? (
        <Notice
          tone="destructive"
          role="alert"
          testId="activate-missing"
          title={t('missingTitle')}
          action={
            <Link href={planHref(planRef)} className={buttonVariants({ variant: 'outline' })}>
              {t('fix')}
            </Link>
          }
        >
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
        </Notice>
      ) : (
        <Note testId="activate-complete">{t('complete')}</Note>
      )}

      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ key, value }) => (
          <Card key={key} className="gap-1 px-4">
            <dt className="text-muted-foreground">{t(key)}</dt>
            <dd
              className="text-xl font-semibold whitespace-nowrap tabular-nums"
              data-testid={`activate-${key}`}
            >
              {value}
            </dd>
          </Card>
        ))}
      </dl>
      {preview.registrationFeeSkipped && <Note testId="activate-skipped">{t('skipped')}</Note>}

      {preview.lateStudents.length > 0 && (
        <SectionCard
          title={t('lateTitle', { month: startName, n: preview.lateStudents.length })}
          testId="activate-late"
        >
          <FieldSet>
            <FieldLegend variant="label">{t('lateHelp')}</FieldLegend>
            <RadioGroup name="late" value={late} onValueChange={(value) => setLate(value as Late)}>
              {(
                [
                  ['START', t('lateStart', { month: startName })],
                  ['MONTH', t('lateMonth')],
                  ['EACH', t('lateEach')],
                ] as const
              ).map(([value, text]) => (
                <Label key={value} className="leading-snug font-normal max-md:min-h-11">
                  <RadioGroupItem value={value} data-testid={`late-${value}`} />
                  {text}
                </Label>
              ))}
            </RadioGroup>
          </FieldSet>
          <ul className="flex max-h-96 flex-col divide-y overflow-y-auto border-t">
            {preview.lateStudents.map(({ student, enrolledOn }) => {
              const name = displayName(student, locale).text;
              return (
                <li
                  key={student.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 text-sm"
                  data-testid="late-student"
                >
                  <span className="flex min-w-0 flex-col">
                    <bdi className="font-medium">{name}</bdi>
                    <span className="text-muted-foreground">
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
                        <NativeSelectOption key={m} value={m}>
                          {monthName(m, locale)}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  )}
                </li>
              );
            })}
          </ul>
        </SectionCard>
      )}

      {preview.canActivate && <WarningCallout>{t('final')}</WarningCallout>}
      <ActionErrorMessage
        code={failure?.code ?? (failure ? 'request.invalid' : undefined)}
        trigger={failure}
        testId="activate-error"
      />
      <p role="status" className="text-sm empty:hidden">
        {pending && t('pending')}
      </p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={planHref(planRef)} className={buttonVariants({ variant: 'outline' })}>
          {tp('actions.back')}
        </Link>
        <Button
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
