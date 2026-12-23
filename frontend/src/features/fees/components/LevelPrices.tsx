'use client';

import { useLocale, useTranslations } from 'next-intl';
import { todayInTunis } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { monthName, plannedPrice, startedPrice } from '../plan';
import type { FeePlan } from '../types';
import { feeName, Row } from './bits';
import { useFeePlan } from './DialogEffects';

/**
 * Registration (F-104 AC-12, AC-15; screen 8): what the chosen level costs, for information. The
 * registration is always possible. Nothing while loading or when the plan cannot be read.
 */
export function LevelPrices({
  establishmentId,
  year,
  levelId,
}: {
  establishmentId: string;
  year: { id: string; startDate: string };
  levelId: string;
}) {
  const { status, plan } = useFeePlan(
    levelId ? { establishmentId, academicYearId: year.id } : null,
  );
  if (!levelId || status !== 'ready') return null;
  return <LevelPricesBox plan={plan} levelId={levelId} yearStart={year.startDate} />;
}

export function LevelPricesBox({
  plan,
  levelId,
  yearStart,
}: {
  plan: FeePlan | null;
  levelId: string;
  yearStart: string;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  if (plan?.status !== 'ACTIVE') {
    return (
      <p role="note" className={note} data-testid="level-draft">
        {t('level.draft')}
      </p>
    );
  }
  // The period that contains today is charged in full, never before the first month billed.
  const from = [todayInTunis().slice(0, 7), yearStart.slice(0, 7), plan.billingStartMonth]
    .sort()
    .at(-1)!;
  const lines = plan.fees
    .filter((f) => f.kind !== 'SERVICE' && !(f.stoppedFrom && f.stoppedFrom <= from))
    .flatMap((f) => {
      const amount = startedPrice(f, levelId, from);
      if (amount) return [{ fee: f, amount, month: from }];
      const later = plannedPrice(f, levelId, from);
      return later ? [{ fee: f, amount: later.amount, month: later.fromMonth }] : [];
    });
  const missing = !lines.some((l) => l.fee.kind === 'TUITION');
  return (
    <>
      {missing && (
        <p role="note" className={note} data-testid="level-missing">
          {t('level.missing')}
        </p>
      )}
      {lines.length > 0 && (
        <section
          data-testid="level-prices"
          className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm dark:border-gray-800 dark:bg-white/3"
        >
          <h3 className="font-semibold text-gray-800 dark:text-white/90">{t('level.title')}</h3>
          <dl className="flex flex-col gap-1.5">
            {lines.map(({ fee, amount, month }) => (
              <Row
                key={fee.id}
                label={
                  fee.rhythm === 'ONCE'
                    ? t('level.once', { fee: feeName(fee, locale) })
                    : t('level.from', {
                        fee: feeName(fee, locale),
                        rhythm: t(`per.${fee.rhythm}`),
                        month: monthName(month, locale, false),
                      })
                }
              >
                {formatMoney(amount, locale)}
              </Row>
            ))}
          </dl>
        </section>
      )}
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('level.help')}</p>
    </>
  );
}

const note =
  'rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300';
