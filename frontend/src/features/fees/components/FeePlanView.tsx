'use client';

import { ResultToast } from '@/components/ResultToast';
import { PlusIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Notice } from '@/components/Notice';
import { PageHeader } from '@/components/PageHeader';
import { PageTitle } from '@/components/PageTitle';
import { SectionCard } from '@/components/SectionCard';
import { WarningCallout } from '@/components/WarningCallout';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { cn } from '@/lib/utils';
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
import { type DiscountType, RulesDialog } from './RulesDialog';

export type FeePlanActions = {
  create: typeof createPlan;
  updateDates: typeof updateDates;
  saveFee: typeof saveFee;
  deleteFee: typeof deleteFee;
  stopFee: typeof stopFee;
  saveRules: typeof saveRules;
  preview: typeof previewChange;
};

type Opened =
  | { kind: 'fee'; feeId: string | null }
  | { kind: 'rules'; type: DiscountType }
  | { kind: 'dates' | 'copy' }
  | null;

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
    <div className="flex flex-col gap-6" data-testid="fee-plan-page">
      <PageHeader>
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle testId="fee-plan-title">{t('title')}</PageTitle>
          {status && (
            <Badge
              variant={
                status === 'ACTIVE' ? 'success' : status === 'DRAFT' ? 'warning' : 'secondary'
              }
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
              disabled={!hydrated}
              onClick={() => open({ kind: 'fee', feeId: null })}
              data-testid="fee-add"
            >
              <PlusIcon data-icon="inline-start" />
              {t('addFee')}
            </Button>
            {plan.status === 'DRAFT' && (
              <Link
                href={planHref(planRef, '/activate')}
                className={buttonVariants()}
                data-testid="fee-plan-review"
              >
                {t('review')}
              </Link>
            )}
          </div>
        )}
      </PageHeader>
      {filters}
      {saved && <ResultToast tone="success" text={t('saved')} testId="fee-plan-saved" />}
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
              <ActionErrorMessage
                code={create.failure?.code}
                trigger={create.failure}
                testId="fee-plan-create-error"
              />
              <div className="flex w-full flex-col justify-center gap-2">
                <Button
                  disabled={!hydrated || create.pending}
                  onClick={() => create.run(() => actions.create(planRef, null))}
                  data-testid="fee-plan-start"
                >
                  {create.pending ? t('actions.saving') : t('empty.start')}
                </Button>
                {copySources.length > 0 && (
                  <Button
                    variant="outline"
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
          <div className="grid gap-4 lg:grid-cols-2">
            <DiscountCard
              plan={plan}
              type="sibling"
              onEdit={edits ? () => open({ kind: 'rules', type: 'sibling' }) : null}
              disabled={!hydrated}
            />
            <DiscountCard
              plan={plan}
              type="staff"
              onEdit={edits ? () => open({ kind: 'rules', type: 'staff' }) : null}
              disabled={!hydrated}
            />
          </div>
          <SectionCard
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
                <dt className="text-muted-foreground">{t('dates.start')}</dt>
                <dd className="font-medium">{monthName(plan.billingStartMonth, locale)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t('dates.due')}</dt>
                <dd className="font-medium">{t('dates.dueDay', { day: plan.dueDay })}</dd>
              </div>
            </dl>
          </SectionCard>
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
          type={opened.type}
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
      <CardHeader className="border-b pt-4">
        <CardTitle>
          <h2>{t('table.title')}</h2>
        </CardTitle>
        <CardDescription>{t('table.legend')}</CardDescription>
      </CardHeader>
      {levels.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground" data-testid="fee-table-no-level">
          {t('table.noLevel')}
        </p>
      ) : (
        <div
          role="region"
          aria-label={t('table.title')}
          // The table scrolls sideways: the keyboard can reach it.
          tabIndex={0}
          className="outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col" className={STICKY}>
                  {t('table.fee')}
                </TableHead>
                {levels.map((l) => (
                  <TableHead key={l.id} scope="col" className="min-w-28 text-end whitespace-normal">
                    {label(l, locale)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {plan.fees.map((fee) => (
                <TableRow key={fee.id} data-testid="fee-row" data-kind={fee.kind}>
                  <TableHead
                    scope="row"
                    className={cn(STICKY, 'h-auto py-2 font-normal whitespace-normal')}
                  >
                    <span className="block font-medium">{feeName(fee, locale)}</span>
                    <span className="block text-xs text-muted-foreground">
                      {[
                        t(`rhythm.${fee.rhythm}`),
                        fee.rhythm === 'MONTH' && t('rhythm.months', { n: fee.periods.length }),
                        fee.kind === 'SERVICE' && t('table.subscription'),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {fee.stoppedFrom && (
                      <Badge variant="secondary" className="mt-1">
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
                  </TableHead>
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

/** The fee name stays visible while the levels scroll under it. */
const STICKY = 'sticky start-0 z-1 min-w-36 bg-card sm:min-w-52';

function PriceCell({ fee, levelId }: { fee: Fee; levelId: string }) {
  const t = useTranslations('feePlan');
  const locale = useLocale();
  const price = levelPrice(fee, levelId);
  if (!price) {
    return fee.kind === 'TUITION' ? (
      <Badge variant="warning">{t('table.missing')}</Badge>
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
        <span className="block text-xs whitespace-nowrap text-muted-foreground">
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
  type: DiscountType;
  onEdit: (() => void) | null;
  disabled: boolean;
}) {
  const t = useTranslations('feePlan');
  const locale = useLocale();
  return (
    <SectionCard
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
          className="flex flex-col gap-1.5 border-t pt-3"
          data-testid="discount-planned"
        >
          <p className="text-sm font-medium">
            {t('discount.planned', { month: monthName(r.fromMonth, locale) })}
          </p>
          <DiscountLines plan={plan} type={type} rules={rulesAt(plan, r.fromMonth)} />
        </div>
      ))}
      <p className="text-sm text-muted-foreground">{t(`${type}.help`)}</p>
    </SectionCard>
  );
}

function DiscountLines({
  plan,
  type,
  rules,
}: {
  plan: FeePlan;
  type: DiscountType;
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
            <bdi className="font-medium">
              <DiscountText value={line.value} />
            </bdi>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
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
      variant={inline ? 'link' : 'ghost'}
      size="sm"
      className={inline ? 'px-0 max-md:px-0' : undefined}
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
    <EmptyState
      testId={testId}
      className="border"
      title={<h2>{title}</h2>}
      description={text}
      action={children}
    />
  );
}

export function Note({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <Notice tone="info" role="note" testId={testId}>
      {children}
    </Notice>
  );
}
