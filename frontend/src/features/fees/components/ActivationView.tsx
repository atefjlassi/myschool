'use client';

import { CheckIcon, FileSpreadsheetIcon, PencilIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { ChoiceLabel } from '@/components/ChoiceLabel';
import { EmptyState } from '@/components/EmptyState';
import { FieldSelect } from '@/components/FieldSelect';
import { Figures } from '@/components/Figures';
import { Notice } from '@/components/Notice';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { PageHeader } from '@/components/PageHeader';
import { PageTitle } from '@/components/PageTitle';
import { Section } from '@/components/Section';
import { WarningCallout } from '@/components/WarningCallout';
import { Button, buttonVariants } from '@/components/ui/button';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { Label } from '@/components/ui/label';
import { SelectInput } from '@/components/SelectInput';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useHydrated } from '@/components/use-hydrated';
import { openingBalancesHref, openingFileHref } from '@/features/opening-balances/links';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { label } from '@/features/setup/catalog-label';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { displayName } from '@/features/students/names';
import { Link } from '@/i18n/navigation';
import { formatPlainDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import type { activatePlan, updateDates as updateDatesAction } from '../actions';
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
      <EmptyState testId="activate-restricted" title={tp('activate.restricted')} />
    </div>
  );
}

/** After the activation, or when somebody else did it. When billing starts later, what about before (F-110 AC-33)? */
export function ActivationDone({
  planRef,
  students,
  start = null,
}: {
  planRef: PlanRef;
  /** `null`: activated earlier. */
  students: number | null;
  /** First month billed, when months of the school year come before it. */
  start?: string | null;
}) {
  const t = useTranslations('feePlan.activate');
  const locale = useLocale();
  const choices = [
    { key: 'nothing', href: planHref(planRef), icon: CheckIcon },
    { key: 'hand', href: openingBalancesHref(planRef.establishmentId), icon: PencilIcon },
    { key: 'file', href: openingFileHref(planRef.establishmentId), icon: FileSpreadsheetIcon },
  ] as const;
  return (
    <div className="flex flex-col gap-6">
      <Trail planRef={planRef} current={t('doneTitle')} />
      <div data-testid="activate-done" className="flex flex-col items-start gap-5">
        <PageTitle focusKey="done">{t('doneTitle')}</PageTitle>
        {students !== null && <p role="status">{t('done', { n: students })}</p>}
        {start ? (
          <Section
            title={t('before.title', { month: monthName(start, locale, false) })}
            description={t('before.body')}
            testId="activate-before"
          >
            <ul className="grid gap-3 md:grid-cols-3">
              {choices.map(({ key, href, icon: Icon }) => (
                <li key={key} className="flex">
                  <Link
                    href={href}
                    prefetch={false}
                    className="flex flex-1 flex-col gap-2 rounded-xl border bg-card p-4 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
                    data-testid={`before-${key}`}
                  >
                    <Icon aria-hidden className="size-5 text-primary" />
                    <strong className="font-heading text-lg font-semibold">
                      {t(`before.${key}`)}
                    </strong>
                    <span className="text-muted-foreground">{t(`before.${key}Help`)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground">{t('before.later')}</p>
          </Section>
        ) : (
          <div className="flex w-full flex-col gap-2 sm:flex-row">
            <Link href="/students" className={buttonVariants()}>
              {t('seeStudents')}
            </Link>
            <Link href={planHref(planRef)} className={buttonVariants({ variant: 'outline' })}>
              {t('seePlan')}
            </Link>
          </div>
        )}
      </div>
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
  today,
  subtitle,
  action,
  updateDates,
}: {
  planRef: PlanRef;
  plan: FeePlan;
  preview: ActivationPreview;
  levels: PlanLevel[];
  /** Active services: one can have subscribers without being in the plan. */
  services: PlanService[];
  months: string[];
  /** `YYYY-MM-DD` in Tunis. */
  today: string;
  /** Establishment and school year. */
  subtitle: ReactNode;
  action: typeof activatePlan;
  updateDates: typeof updateDatesAction;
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
  const first = months[0] ?? start;
  const current = today.slice(0, 7);
  // F-110 AC-14: a month of the year has passed, so the past is a choice. No answer is chosen in advance.
  const asksSince = current > first && months.length > 1;
  const later = months.slice(1);
  const [since, setSince] = useState<'NOW' | 'YEAR' | null>(null);
  const [month, setMonth] = useState(
    start > first ? start : (later.find((m) => m >= current) ?? later.at(-1) ?? start),
  );
  const [askedSince, setAskedSince] = useState(false);
  const dates = useSetupAction();
  const wanted = since === 'YEAR' ? first : since === 'NOW' ? month : null;
  /** The figures are those of the answer. */
  const answered = !asksSince || (wanted === start && !dates.pending);
  function answer(next: 'NOW' | 'YEAR', chosenMonth = month) {
    setSince(next);
    setMonth(chosenMonth);
    const from = next === 'YEAR' ? first : chosenMonth;
    if (from === start) return;
    dates.run(() =>
      updateDates(planRef, { version: plan.version, billingStartMonth: from, dueDay: plan.dueDay }),
    );
  }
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
    ...(asksSince
      ? [
          {
            key: 'alreadyLate' as const,
            value: formatMoney(preview.alreadyLate ?? '0.000', locale),
          },
        ]
      : []),
  ] as const;

  const activate = () => {
    if (!answered) {
      setAskedSince(true);
      document.getElementById('since-NOW')?.focus();
      return;
    }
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
  };

  return (
    <div className="flex flex-col gap-6" data-testid="activate-page">
      <Trail planRef={planRef} current={tp('review')} />
      <PageHeader className="flex-col items-start gap-3">
        <PageTitle testId="activate-title">{tp('review')}</PageTitle>
        <p className="flex flex-wrap gap-x-5 text-muted-foreground">{subtitle}</p>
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

      {asksSince && (
        <FieldSet data-testid="activate-since" className="max-w-3xl gap-3">
          <FieldLegend>{t('since.title')}</FieldLegend>
          <p className="text-muted-foreground">{t('since.once')}</p>
          {askedSince && !since && (
            <p role="alert" className="text-destructive" data-testid="since-missing">
              {t('since.missing')}
            </p>
          )}
          <RadioGroup
            name="since"
            aria-label={t('since.title')}
            value={since ?? ''}
            disabled={!hydrated || dates.pending || pending}
            onValueChange={(value) => answer(value as 'NOW' | 'YEAR')}
            className="gap-3"
          >
            <ChoiceLabel className="items-start py-3">
              <RadioGroupItem id="since-NOW" value="NOW" className="mt-1" data-testid="since-NOW" />
              <span className="flex flex-col gap-1">
                <strong className="font-medium">
                  {t('since.now')} {monthName(month, locale)}
                </strong>
                <span className="text-muted-foreground">{t('since.nowHelp')}</span>
              </span>
            </ChoiceLabel>
            <ChoiceLabel className="items-start py-3">
              <RadioGroupItem value="YEAR" className="mt-1" data-testid="since-YEAR" />
              <span className="flex flex-col gap-1">
                <strong className="font-medium">
                  {t('since.year', { month: monthName(first, locale) })}
                </strong>
                <span className="text-muted-foreground">{t('since.yearHelp')}</span>
              </span>
            </ChoiceLabel>
          </RadioGroup>
          {since === 'NOW' && (
            <div className="sm:w-64">
              <FieldSelect
                id="since-month"
                label={t('since.nowMonth')}
                value={month}
                disabled={dates.pending || pending}
                onValueChange={(next) => answer('NOW', next)}
                options={later.map((m) => ({ value: m, label: monthName(m, locale) }))}
                data-testid="since-month"
              />
            </div>
          )}
          <ActionErrorMessage
            code={dates.failure?.code}
            trigger={dates.failure}
            testId="since-error"
          />
        </FieldSet>
      )}
      {!answered && (
        <p role="status" className="border-y py-3 text-muted-foreground" data-testid="since-wait">
          {since ? t('since.saving') : t('since.wait')}
        </p>
      )}

      {answered && (
        <Figures
          figures={stats.map(({ key, value }) => ({
            key,
            label: t(key),
            value,
            testId: `activate-${key}`,
          }))}
        />
      )}
      {answered && preview.registrationFeeSkipped && (
        <Note testId="activate-skipped">{t('skipped')}</Note>
      )}

      {answered && preview.lateStudents.length > 0 && (
        <Section
          sheet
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
                    <SelectInput
                      className="w-full sm:w-52"
                      aria-label={t('lateFrom', { name })}
                      value={chosen[student.id] ?? start}
                      onValueChange={(month) => setChosen((c) => ({ ...c, [student.id]: month }))}
                      options={billed.map((m) => ({ value: m, label: monthName(m, locale) }))}
                      data-testid="late-month"
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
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
          disabled={!hydrated || pending || dates.pending || !preview.canActivate}
          onClick={activate}
          data-testid="activate-save"
        >
          {t('confirm')}
        </Button>
      </div>
    </div>
  );
}
