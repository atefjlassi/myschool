'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Notice } from '@/components/Notice';
import { SectionCard } from '@/components/SectionCard';
import { Button } from '@/components/ui/button';
import { Amount } from '@/features/fees/components/bits';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { compareAmounts, formatMoney, isZero, subtractAmounts } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { FormErrors } from '../form';
import { groupLines, installmentLine, severalYears } from '../format';
import type { AccountInstallment, AccountStudent } from '../types';
import type { useSharing } from '../use-sharing';
import { GroupRow, useFirstNames } from './bits';
import { FromTo } from './effect';
import { SharingFields } from './SharingFields';

const VISIBLE = 5;

/** "Répartition proposée / modifiée" (AC-7 to AC-10): what the money pays, and what is left over. */
export function SharingPanel({
  installments,
  students,
  left,
  total,
  typed,
  byHandTotal,
  errors,
  sharing,
  onEdit,
  onReset,
  onChange,
  children,
}: {
  installments: readonly AccountInstallment[];
  students: readonly AccountStudent[];
  /** Of the family, before this payment. */
  left: string;
  total: string;
  typed: Record<string, string> | null;
  /** Sum of the lines typed by hand. */
  byHandTotal: string | null;
  errors: FormErrors;
  sharing: ReturnType<typeof useSharing>;
  onEdit: () => void;
  onReset: () => void;
  onChange: (installmentId: string, value: string) => void;
  /** Under the sums: what saves them. */
  children: ReactNode;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const nameOf = useFirstNames(students);
  const { proposal, state, loading } = sharing;
  const lines = proposal?.lines ?? [];
  const groups = groupLines(
    lines.map((l) => installmentLine(l.installment, l.amount)),
    locale,
  );
  const withYear = severalYears(lines.map((l) => l.installment));
  const shared = byHandTotal ?? proposal?.shared ?? '0.000';
  const before = proposal?.balanceBefore.left ?? left;
  const over = subtractAmounts(total, shared);
  const row = (g: (typeof groups)[number]) => (
    <GroupRow key={g.key} group={g} name={nameOf(g.studentId)} withYear={withYear} />
  );

  return (
    <SectionCard
      className="max-lg:order-3"
      title={typed ? t('sharing.changed') : t('sharing.proposed')}
      actions={
        installments.length > 0 && (
          <Button
            type="button"
            variant="link"
            aria-label={typed ? undefined : t('sharing.editNamed')}
            onClick={typed ? onReset : onEdit}
            data-testid={typed ? 'sharing-reset' : 'sharing-edit'}
          >
            {typed ? t('sharing.reset') : t('sharing.edit')}
          </Button>
        )
      }
    >
      {typed ? (
        <SharingFields
          installments={installments}
          students={students}
          typed={typed}
          errors={errors}
          onChange={onChange}
        />
      ) : installments.length === 0 && groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('sharing.empty')}</p>
      ) : groups.length === 0 ? (
        !state && (
          <p className="text-sm text-muted-foreground">
            {loading ? t('sharing.loading') : t('sharing.start')}
          </p>
        )
      ) : (
        <div
          aria-busy={loading}
          className={cn('text-sm transition-opacity', loading && 'opacity-60')}
          data-testid="sharing-proposal"
        >
          <ul>{groups.slice(0, VISIBLE).map(row)}</ul>
          {groups.length > VISIBLE && (
            <details>
              <summary className="flex w-fit cursor-pointer items-center py-2 text-link max-md:min-h-11">
                {t('sharing.others', { count: groups.length - VISIBLE })}
              </summary>
              <ul>{groups.slice(VISIBLE).map(row)}</ul>
            </details>
          )}
        </div>
      )}

      {state?.status === 'refused' && (
        <ActionErrorMessage code={state.code} testId="sharing-refused" inPage />
      )}
      {state?.status === 'expired' && (
        <Notice tone="destructive" role="alert">
          {t('effect.expired')}
        </Notice>
      )}
      {state?.status === 'failed' && (
        <Notice
          tone="destructive"
          role="alert"
          action={
            <Button type="button" variant="outline" size="sm" onClick={sharing.reload}>
              {t('retry')}
            </Button>
          }
        >
          {t('sharing.failed')}
        </Notice>
      )}

      <dl className="border-t pt-3 text-sm" aria-live="polite" data-testid="sharing-sums">
        <Sum label={t('sharing.total')} strong testId="sum-total">
          {formatMoney(total, locale)}
        </Sum>
        <Sum label={t('sharing.shared')} testId="sum-shared">
          <Amount value={shared} />
        </Sum>
        {(typed || proposal) && compareAmounts(over, '0.000') > 0 && (
          <Sum label={t('sharing.creditMade')} bold testId="sum-credit">
            <Amount value={typed ? over : proposal!.credit} />
          </Sum>
        )}
        {typed && !isZero(total) && compareAmounts(over, '0.000') < 0 && (
          <Sum label={t('sharing.tooMuch')} wrong testId="sum-over">
            <Amount value={subtractAmounts(shared, total)} />
          </Sum>
        )}
        <Sum label={t('sharing.left')} testId="sum-left">
          <FromTo from={before} to={subtractAmounts(before, shared)} />
        </Sum>
      </dl>
      {children}
    </SectionCard>
  );
}

function Sum({
  label,
  children,
  testId,
  strong = false,
  bold = false,
  wrong = false,
}: {
  label: string;
  children: ReactNode;
  testId: string;
  strong?: boolean;
  bold?: boolean;
  wrong?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex justify-between gap-3 py-0.5',
        strong && 'text-base font-semibold',
        bold && 'font-medium',
        wrong && 'text-destructive',
      )}
    >
      <dt>{label}</dt>
      <dd data-testid={testId}>{children}</dd>
    </div>
  );
}
