'use client';

import { useLocale, useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { PageTitle } from '@/components/PageTitle';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { monthName } from '@/features/fees/plan';
import { addMonths } from '@/features/fees/student';
import { amountText, listJoin } from '@/features/payments/format';
import { Link } from '@/i18n/navigation';
import { formatMoney, isZero } from '@/lib/money';
import type { OpeningBalanceEffect, OpeningBalanceKind } from '../types';

export function OpeningTrail({ planLink, current }: { planLink: string; current: string }) {
  const t = useTranslations('openingBalances');
  return (
    <PageBreadcrumb
      parents={[{ href: planLink, label: t('plans'), testId: 'opening-back' }]}
      current={current}
    />
  );
}

/** SECRETARY and ACCOUNTANT receive money: they see the amounts elsewhere (business rule 6). */
export function OpeningRestricted() {
  const t = useTranslations('openingBalances');
  return (
    <div className="flex flex-col gap-6">
      <OpeningTrail planLink="/fee-plan" current={t('title')} />
      <EmptyState testId="opening-restricted" title={t('restricted')} />
    </div>
  );
}

/** AC-5: without active prices nobody knows which months are paid ahead. */
export function OpeningClosed({ planLink }: { planLink: string }) {
  const t = useTranslations('openingBalances');
  return (
    <div className="flex flex-col gap-6">
      <OpeningTrail planLink={planLink} current={t('title')} />
      <PageTitle testId="opening-title">{t('title')}</PageTitle>
      <EmptyState
        testId="opening-closed"
        title={<h2>{t('closed.title')}</h2>}
        description={t('closed.body')}
        action={
          <Link href={planLink} className={buttonVariants()}>
            {t('closed.open')}
          </Link>
        }
      />
    </div>
  );
}

/** "Reste dû", "Payé d'avance" or "À jour": a word, not only a colour. */
export function KindBadge({ kind }: { kind: OpeningBalanceKind | null }) {
  const t = useTranslations('openingBalances');
  return (
    <Badge
      variant={kind === 'OWED' ? 'destructive' : kind === 'PAID_AHEAD' ? 'success' : 'secondary'}
      data-testid="kind"
    >
      {t(`kind.${kind ?? 'NONE'}`)}
    </Badge>
  );
}

/** The months that money paid ahead pays, in words: "janvier à mars, une partie de : avril". */
export function useMonthsText() {
  const t = useTranslations('openingBalances');
  const locale = useLocale();
  return (effect: OpeningBalanceEffect): string => {
    const name = (month: string) => monthName(month, locale, false);
    const full = effect.months.filter((m) => m.settled).map((m) => m.month);
    const inRow = full.every((m, i) => i === 0 || m === addMonths(full[i - 1], 1));
    const parts =
      full.length > 2 && inRow
        ? [t('effect.range', { from: name(full[0]), to: name(full.at(-1)!) })]
        : full.map(name);
    for (const m of effect.months.filter((x) => !x.settled)) {
      parts.push(t('effect.part', { month: name(m.month), amount: amountText(m.amount) }));
    }
    if (!isZero(effect.credit)) {
      parts.push(t('effect.credit', { amount: formatMoney(effect.credit, locale) }));
    }
    return listJoin(parts, locale);
  };
}

/** What an amount gives: late at once, or the months it pays (AC-10). */
export function EffectText({
  kind,
  effect,
}: {
  kind: OpeningBalanceKind | null;
  effect: OpeningBalanceEffect;
}) {
  const t = useTranslations('openingBalances');
  const locale = useLocale();
  const months = useMonthsText()(effect);
  if (kind === 'OWED') {
    const late = !isZero(effect.late);
    return (
      <>
        <Badge variant={late ? 'destructive' : 'success'}>
          {late ? t('effect.late') : t('effect.paid')}
        </Badge>
        <span className="text-muted-foreground">
          {late && t('effect.first', { amount: formatMoney(effect.late, locale) })} {months}
        </span>
      </>
    );
  }
  if (kind === 'PAID_AHEAD') {
    return (
      <>
        <Badge variant="success">{t('effect.paid')}</Badge>
        <span className="text-muted-foreground first-letter:uppercase">{months}</span>
      </>
    );
  }
  return (
    <span className="text-muted-foreground">
      {t('effect.removed')} {months}
    </span>
  );
}
