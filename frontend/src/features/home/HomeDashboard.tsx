import { UsersIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Notice } from '@/components/Notice';
import type { FeeTodo } from '@/features/fees/types';
import type { HomeMoney } from '@/features/payments/tracking/data';
import { todayInTunis } from '@/lib/dates';
import type { HomeData } from './data';
import { FeeTodoCards } from './FeeTodoCards';
import { HomeActions } from './HomeActions';
import { HomeBoard } from './HomeBoard';
import { LatestRegistrations } from './LatestRegistrations';
import { MoneyCard } from './MoneyCard';
import { SchoolFigures } from './SchoolFigures';
import { TodoNotebook } from './TodoNotebook';

/**
 * Home of the school staff (ADR-0022, F-102 AC-37): the blackboard with the daily actions, what waits, the
 * school in figures and the latest registrations. Presentational: the page loads.
 */
export function HomeDashboard({
  name,
  data,
  setup = null,
  fees = null,
  money = [],
  canWrite,
  canPay = false,
  awaitingSetup = false,
  showEstablishment,
  today = todayInTunis(),
  boardWrites = false,
}: {
  name: string;
  data: HomeData;
  /** Card shown while the setup is unfinished. */
  setup?: ReactNode;
  /** Fee plans to activate and fees to verify, for OWNER and DIRECTOR (F-104). */
  fees?: FeeTodo | null;
  /** One card per school (F-106). */
  money?: HomeMoney[];
  canWrite: boolean;
  canPay?: boolean;
  /** No establishment yet: a secretary has no `setup` card, but is told the same. */
  awaitingSetup?: boolean;
  showEstablishment: boolean;
  today?: string;
  boardWrites?: boolean;
}) {
  const t = useTranslations('home');
  const { counts, latest, incomplete } = data;
  const empty = counts?.all === 0;
  const failed = !counts || !latest || !incomplete || data.familyCount === null;
  const feeCards = fees && <FeeTodoCards todo={fees} showEstablishment={showEstablishment} />;
  return (
    <div className="flex flex-col gap-6" data-testid="home-dashboard">
      <HomeBoard
        name={name}
        today={today}
        writes={boardWrites}
        actions={
          (!empty || canWrite) && (
            <HomeActions canSearch={!empty} canRegister={canWrite} canPay={canPay && !empty} />
          )
        }
      />
      {setup}
      {failed && (
        <Notice tone="destructive" role="alert" testId="home-error">
          {t('loadError')}
        </Notice>
      )}
      {empty ? (
        <>
          {feeCards}
          <EmptyState
            testId="home-empty"
            className="border"
            icon={UsersIcon}
            title={<h2>{t('emptyTitle')}</h2>}
            description={
              canWrite
                ? t('emptyBody')
                : setup || awaitingSetup
                  ? t('emptySetup')
                  : t('emptyReadOnly')
            }
          />
        </>
      ) : (
        <>
          {money.map((m) => (
            <MoneyCard key={m.establishment.id} money={m} named={money.length > 1} />
          ))}
          <div className="grid items-start gap-4 lg:grid-cols-[2fr_1fr]">
            <div className="flex min-w-0 flex-col gap-4">
              {counts && (
                <TodoNotebook
                  withoutClass={counts.withoutClass}
                  incomplete={counts.incomplete}
                  examples={incomplete ?? []}
                  canWrite={canWrite}
                />
              )}
              {feeCards}
            </div>
            <SchoolFigures
              academicYearLabel={data.academicYearLabel}
              counts={{
                students: counts?.active,
                families: data.familyCount,
                classes: data.classCount,
              }}
            />
          </div>
          {latest && latest.length > 0 && (
            <LatestRegistrations students={latest} showEstablishment={showEstablishment} />
          )}
        </>
      )}
    </div>
  );
}
