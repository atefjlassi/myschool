'use client';

import { ResultToast } from '@/components/ResultToast';
import { PlusIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { DataList, DataRow } from '@/components/Facts';
import { Notice } from '@/components/Notice';
import { PageHeader } from '@/components/PageHeader';
import { PageTitle } from '@/components/PageTitle';
import { Section } from '@/components/Section';
import { WarningCallout } from '@/components/WarningCallout';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { openingBalancesHref } from '@/features/opening-balances/links';
import { useSetupAction } from '@/features/setup/use-setup-action';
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
import { monthName, planHref } from '../plan';
import type { CopySource, FeePlan, PlanLevel, PlanRef, PlanService, Term } from '../types';
import { EditButton } from './EditButton';
import { CopyDialog } from './CopyDialog';
import { DatesDialog } from './DatesDialog';
import { DiscountCard } from './DiscountCard';
import { FeeDialog } from './FeeDialog';
import { PriceTable } from './PriceTable';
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
            {plan.status === 'ACTIVE' && (
              <Link
                href={openingBalancesHref(planRef.establishmentId)}
                prefetch={false}
                className={buttonVariants({ variant: 'outline' })}
                data-testid="fee-plan-opening"
              >
                {t('openingBalances')}
              </Link>
            )}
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
      {filters && <div>{filters}</div>}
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
          <div className="grid gap-x-14 gap-y-10 border-t pt-8 md:grid-cols-2 xl:grid-cols-3">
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
            <Section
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
              <DataList>
                <DataRow label={t('dates.start')}>
                  {monthName(plan.billingStartMonth, locale)}
                </DataRow>
                <DataRow label={t('dates.due')}>{t('dates.dueDay', { day: plan.dueDay })}</DataRow>
              </DataList>
            </Section>
          </div>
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
    <EmptyState testId={testId} title={<h2>{title}</h2>} description={text} action={children} />
  );
}

export function Note({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <Notice tone="info" role="note" testId={testId}>
      {children}
    </Notice>
  );
}
