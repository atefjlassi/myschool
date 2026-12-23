'use client';

import { PlusIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { PageTitle } from '@/components/PageTitle';
import { WarningCallout } from '@/components/WarningCallout';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useHydrated } from '@/components/use-hydrated';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { label } from '@/features/setup/catalog-label';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { Card } from '@/features/students/components/bits';
import { ListCard } from '@/features/students/components/ListTabs';
import { Link } from '@/i18n/navigation';
import type {
  createPlan,
  deleteFee,
  previewChange,
  saveFee,
  saveRules,
  stopFee,
  updateDates,
} from '../actions';
import { formatAmount } from '@/lib/money';
import { levelPrice, monthName, planHref, plannedRules, rulesAt, typedDiscount } from '../plan';
import type {
  CopySource,
  DiscountValue,
  Fee,
  FeePlan,
  PlanLevel,
  PlanRef,
  PlanService,
  Term,
} from '../types';
import { Amount, feeName } from './bits';
import { CopyDialog } from './CopyDialog';
import { DatesDialog } from './DatesDialog';
import { FeeDialog } from './FeeDialog';
import { RulesDialog } from './RulesDialog';

export type FeePlanActions = {
  create: typeof createPlan;
  updateDates: typeof updateDates;
  saveFee: typeof saveFee;
  deleteFee: typeof deleteFee;
  stopFee: typeof stopFee;
  saveRules: typeof saveRules;
  preview: typeof previewChange;
};

type Opened = { kind: 'fee'; feeId: string | null } | { kind: 'rules' | 'dates' | 'copy' } | null;

/**
 * "Tarifs" (F-104 AC-1..AC-5, AC-8..AC-11, AC-24, AC-27; docs/design/F-104-services-fee-plans,
 * screen 1): fees × levels, automatic discounts, billing dates. Read by the four roles.
 */
export function FeePlanView({
  planRef,
  plan,
  levels,
  months,
  terms,
  services,
  copySources,
  canEdit,
  filters,
  actions,
}: {
  /** `null`: no establishment or school year yet. */
  planRef: PlanRef | null;
  plan: FeePlan | null;
  levels: PlanLevel[];
  /** Months of the school year. */
  months: string[];
  terms: Term[];
  services: PlanService[];
  copySources: CopySource[];
  canEdit: boolean;
  filters?: ReactNode;
  actions: FeePlanActions;
}) {
  const t = useTranslations('feePlan');
  const locale = useLocale();
  const hydrated = useHydrated();
  const [opened, setOpened] = useState<Opened>(null);
  const [saved, setSaved] = useState(false);
  const [notCopied, setNotCopied] = useState<string[]>([]);
  const create = useSetupAction();
  const close = () => setOpened(null);
  const open = (next: Opened) => {
    setSaved(false);
    setOpened(next);
  };
  const done = () => {
    close();
    setSaved(true);
  };
  const edits = canEdit && !!plan?.canEdit;
  const status = plan?.closed ? 'CLOSED' : plan?.status;
  const openedFee =
    opened?.kind === 'fee' ? (plan?.fees.find((f) => f.id === opened.feeId) ?? null) : null;

  return (
    <div className="flex flex-col gap-5" data-testid="fee-plan-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle testId="fee-plan-title">{t('title')}</PageTitle>
          {status && (
            <Badge
              color={status === 'ACTIVE' ? 'success' : status === 'DRAFT' ? 'warning' : 'gray'}
              data-testid="fee-plan-status"
            >
              {t(`status.${status}`)}
            </Badge>
          )}
        </div>
        {edits && plan && planRef && (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Button
              variant="outline"
              className="h-11"
              disabled={!hydrated}
              onClick={() => open({ kind: 'fee', feeId: null })}
              data-testid="fee-add"
            >
              <PlusIcon />
              {t('addFee')}
            </Button>
            {plan.status === 'DRAFT' && (
              <Link
                href={planHref(planRef, '/activate')}
                className={buttonVariants({ className: 'h-11' })}
                data-testid="fee-plan-review"
              >
                {t('review')}
              </Link>
            )}
          </div>
        )}
      </div>
      {filters}
      <p role="status" className="text-sm text-green-700 empty:hidden dark:text-green-500">
        {saved && t('saved')}
      </p>
      {notCopied.length > 0 && (
        <WarningCallout testId="fee-plan-not-copied">
          {t('copy.notCopied', { names: notCopied.join(', ') })}
        </WarningCallout>
      )}

      {!planRef ? (
        <Empty testId="fee-plan-no-year" title={t('noYear')} />
      ) : !plan ? (
        <Empty
          testId="fee-plan-empty"
          title={t('empty.title')}
          text={canEdit ? t('empty.body') : t('empty.readOnly')}
        >
          {canEdit && (
            <>
              <ActionErrorMessage code={create.failure?.code} testId="fee-plan-create-error" />
              <div className="flex w-full flex-col justify-center gap-2 sm:flex-row">
                <Button
                  className="h-11"
                  disabled={!hydrated || create.pending}
                  onClick={() => create.run(() => actions.create(planRef, null))}
                  data-testid="fee-plan-start"
                >
                  {create.pending ? t('actions.saving') : t('empty.start')}
                </Button>
                {copySources.length > 0 && (
                  <Button
                    variant="outline"
                    className="h-11"
                    disabled={!hydrated}
                    onClick={() => open({ kind: 'copy' })}
                    data-testid="fee-plan-copy"
                  >
                    {t('empty.copy')}
                  </Button>
                )}
              </div>
            </>
          )}
        </Empty>
      ) : (
        <>
          {plan.closed ? (
            <Note testId="fee-plan-closed">{t('closedNote')}</Note>
          ) : (
            plan.status === 'DRAFT' && (
              <WarningCallout testId="fee-plan-draft">{t('draftNote')}</WarningCallout>
            )
          )}
          <PriceTable
            plan={plan}
            levels={levels}
            onEdit={edits ? (fee) => open({ kind: 'fee', feeId: fee.id }) : null}
            disabled={!hydrated}
          />
          <div className="grid gap-5 lg:grid-cols-2">
            <DiscountCard
              plan={plan}
              type="sibling"
              onEdit={edits ? () => open({ kind: 'rules' }) : null}
              disabled={!hydrated}
            />
            <DiscountCard
              plan={plan}
              type="staff"
              onEdit={edits ? () => open({ kind: 'rules' }) : null}
              disabled={!hydrated}
            />
          </div>
          <Card
            title={t('dates.title')}
            testId="fee-plan-dates"
            actions={
              edits && (
                <EditButton
                  name={t('dates.title')}
                  onClick={() => open({ kind: 'dates' })}
                  disabled={!hydrated}
                  testId="dates-edit"
                />
              )
            }
          >
            <dl className="flex flex-wrap gap-x-12 gap-y-3 text-sm">
              <div>
                <dt className="text-gray-600 dark:text-gray-400">{t('dates.start')}</dt>
                <dd className="font-semibold text-gray-800 dark:text-white/90">
                  {monthName(plan.billingStartMonth, locale)}
                </dd>
              </div>
              <div>
                <dt className="text-gray-600 dark:text-gray-400">{t('dates.due')}</dt>
                <dd className="font-semibold text-gray-800 dark:text-white/90">
                  {t('dates.dueDay', { day: plan.dueDay })}
                </dd>
              </div>
            </dl>
          </Card>
        </>
      )}

      {planRef && opened?.kind === 'copy' && (
        <CopyDialog
          planRef={planRef}
          sources={copySources}
          action={actions.create}
          onClose={close}
          onDone={(names) => {
            setNotCopied(names);
            done();
          }}
        />
      )}
      {planRef && plan && opened?.kind === 'fee' && (openedFee || !opened.feeId) && (
        <FeeDialog
          key={opened.feeId ?? 'new'}
          planRef={planRef}
          plan={plan}
          fee={openedFee}
          levels={levels}
          months={months}
          terms={terms}
          services={services}
          actions={actions}
          onClose={close}
          onDone={done}
        />
      )}
      {planRef && plan && opened?.kind === 'rules' && (
        <RulesDialog
          planRef={planRef}
          plan={plan}
          months={months}
          action={actions.saveRules}
          preview={actions.preview}
          onClose={close}
          onDone={done}
        />
      )}
      {planRef && plan && opened?.kind === 'dates' && (
        <DatesDialog
          planRef={planRef}
          plan={plan}
          months={months}
          action={actions.updateDates}
          onClose={close}
          onDone={done}
        />
      )}
    </div>
  );
}

function PriceTable({
  plan,
  levels,
  onEdit,
  disabled,
}: {
  plan: FeePlan;
  levels: PlanLevel[];
  onEdit: ((fee: Fee) => void) | null;
  disabled: boolean;
}) {
  const t = useTranslations('feePlan');
  const locale = useLocale();
  return (
    <ListCard testId="fee-table">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3.5 sm:px-5">
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
          {t('table.title')}
        </h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('table.legend')}</p>
      </div>
      {levels.length === 0 ? (
        <p
          className="border-t border-gray-200 px-4 py-4 text-sm text-gray-600 sm:px-5 dark:border-gray-800 dark:text-gray-400"
          data-testid="fee-table-no-level"
        >
          {t('table.noLevel')}
        </p>
      ) : (
        <div
          role="region"
          aria-label={t('table.title')}
          // The table scrolls sideways: the keyboard can reach it.
          tabIndex={0}
          className="border-t border-gray-200 outline-none focus-visible:ring-3 focus-visible:ring-brand-500/20 dark:border-gray-800"
        >
          <Table>
            <TableHeader className="bg-gray-50 dark:bg-white/3">
              <TableRow>
                <TableHead scope="col" className={cn0(STICKY, 'bg-gray-50 dark:bg-[#1b2231]')}>
                  {t('table.fee')}
                </TableHead>
                {levels.map((l) => (
                  <TableHead
                    key={l.id}
                    scope="col"
                    className="h-auto min-w-28 py-3 text-end whitespace-normal"
                  >
                    {label(l, locale)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {plan.fees.map((fee) => (
                <TableRow key={fee.id} data-testid="fee-row" data-kind={fee.kind}>
                  <th
                    scope="row"
                    className={cn0(
                      STICKY,
                      'bg-white px-4 py-3 text-start align-middle font-normal dark:bg-[#171f2f]',
                    )}
                  >
                    <span className="block font-medium text-gray-800 dark:text-white/90">
                      {feeName(fee, locale)}
                    </span>
                    <span className="block text-xs text-gray-600 dark:text-gray-400">
                      {[
                        t(`rhythm.${fee.rhythm}`),
                        fee.rhythm === 'MONTH' && t('rhythm.months', { n: fee.periods.length }),
                        fee.kind === 'SERVICE' && t('table.subscription'),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {fee.stoppedFrom && (
                      <Badge color="gray" size="sm" className="mt-1">
                        {t('table.stopped', { month: monthName(fee.stoppedFrom, locale) })}
                      </Badge>
                    )}
                    {/* Here, not in a last column: always in view, however many levels there are. */}
                    {onEdit && !fee.stoppedFrom && (
                      <EditButton
                        name={feeName(fee, locale)}
                        onClick={() => onEdit(fee)}
                        disabled={disabled}
                        testId="fee-edit"
                        inline
                      />
                    )}
                  </th>
                  {levels.map((l) => (
                    <TableCell key={l.id} className="text-end" data-testid="fee-price">
                      <PriceCell fee={fee} levelId={l.id} />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </ListCard>
  );
}

/** The fee name stays visible while the levels scroll (design v2, 15). */
const STICKY = 'sticky start-0 z-1 min-w-36 sm:min-w-52';
const cn0 = (...names: string[]) => names.join(' ');

function PriceCell({ fee, levelId }: { fee: Fee; levelId: string }) {
  const t = useTranslations('feePlan');
  const locale = useLocale();
  const price = levelPrice(fee, levelId);
  if (!price) {
    return fee.kind === 'TUITION' ? (
      <Badge color="warning" size="sm">
        {t('table.missing')}
      </Badge>
    ) : (
      <>
        <span aria-hidden>–</span>
        <span className="sr-only">{t('table.notConcerned')}</span>
      </>
    );
  }
  const free = (amount: string) => /^0+\.000$/.test(amount);
  return (
    <>
      {free(price.amount) ? t('table.free') : <Amount value={price.amount} />}
      {price.before && (
        <span className="block text-xs whitespace-nowrap text-gray-600 dark:text-gray-400">
          {t('table.before', {
            month: monthName(price.before.until, locale, false),
            amount: free(price.before.amount)
              ? t('table.free')
              : `\u2066${formatAmount(price.before.amount)}\u2069`,
          })}
        </span>
      )}
    </>
  );
}

function DiscountCard({
  plan,
  type,
  onEdit,
  disabled,
}: {
  plan: FeePlan;
  type: 'sibling' | 'staff';
  onEdit: (() => void) | null;
  disabled: boolean;
}) {
  const t = useTranslations('feePlan');
  const locale = useLocale();
  return (
    <Card
      title={t(`${type}.title`)}
      testId={`discount-${type}`}
      actions={
        onEdit && (
          <EditButton
            name={t(`${type}.title`)}
            onClick={onEdit}
            disabled={disabled}
            testId={`rules-edit-${type}`}
          />
        )
      }
    >
      <DiscountLines plan={plan} type={type} rules={rulesAt(plan, null)} />
      {plannedRules(plan).map((r) => (
        <div
          key={r.fromMonth}
          className="flex flex-col gap-1.5 border-t border-gray-200 pt-3 dark:border-gray-800"
          data-testid="discount-planned"
        >
          <p className="text-sm font-medium">
            {t('discount.planned', { month: monthName(r.fromMonth, locale) })}
          </p>
          <DiscountLines plan={plan} type={type} rules={rulesAt(plan, r.fromMonth)} />
        </div>
      ))}
      <p className="text-sm text-gray-600 dark:text-gray-400">{t(`${type}.help`)}</p>
    </Card>
  );
}

function DiscountLines({
  plan,
  type,
  rules,
}: {
  plan: FeePlan;
  type: 'sibling' | 'staff';
  rules: ReturnType<typeof rulesAt>;
}) {
  const t = useTranslations('feePlan');
  const locale = useLocale();
  const feeIds = type === 'sibling' ? rules.siblingFeeIds : rules.staffFeeIds;
  const lines =
    type === 'sibling'
      ? rules.sibling.map((r) => ({
          name: t(`sibling.rank${r.childRank}` as 'sibling.rank2'),
          value: r as DiscountValue,
        }))
      : rules.staff
        ? [{ name: t('staff.label'), value: rules.staff }]
        : [];
  const fees = plan.fees.filter((f) => feeIds.includes(f.id)).map((f) => feeName(f, locale));
  if (lines.length === 0) return <p className="text-sm">{t('discount.none')}</p>;
  return (
    <>
      <ul className="flex flex-col gap-1.5 text-sm">
        {lines.map((line) => (
          <li key={line.name} className="flex justify-between gap-4">
            <span>{line.name}</span>
            <bdi className="font-semibold text-gray-800 dark:text-white/90">
              <DiscountText value={line.value} />
            </bdi>
          </li>
        ))}
      </ul>
      <p className="text-sm text-gray-600 dark:text-gray-400">
        {fees.length > 0 ? t('discount.on', { fees: fees.join(', ') }) : t('discount.onNothing')}
      </p>
    </>
  );
}

function DiscountText({ value }: { value: DiscountValue }) {
  const t = useTranslations('feePlan');
  const { text, unit } = typedDiscount(value);
  return (
    <>
      <span dir="ltr">{text}</span> {unit === 'RATE' ? t('rules.rate') : t('rules.amount')}
    </>
  );
}

function EditButton({
  name,
  onClick,
  disabled,
  testId,
  inline = false,
}: {
  name: string;
  onClick: () => void;
  disabled: boolean;
  testId: string;
  /** Under a text, aligned with it. */
  inline?: boolean;
}) {
  const t = useTranslations('feePlan');
  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn0('max-md:h-11', inline ? '-ms-4 text-brand-600 dark:text-brand-400' : '')}
      onClick={onClick}
      disabled={disabled}
      aria-label={t('editNamed', { name })}
      data-testid={testId}
    >
      {t('edit')}
    </Button>
  );
}

export function Empty({
  title,
  text,
  children,
  testId,
}: {
  title: string;
  text?: string;
  children?: ReactNode;
  testId: string;
}) {
  return (
    <section
      data-testid={testId}
      className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-gray-300 p-8 text-center dark:border-gray-700"
    >
      <h2 className="font-semibold text-gray-800 dark:text-white/90">{title}</h2>
      {text && <p className="text-sm text-gray-600 dark:text-gray-400">{text}</p>}
      {children}
    </section>
  );
}

export function Note({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <p
      role="note"
      data-testid={testId}
      className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300"
    >
      {children}
    </p>
  );
}
