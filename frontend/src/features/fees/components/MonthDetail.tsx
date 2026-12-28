import { useLocale, useTranslations } from 'next-intl';
import { LabelBadge } from '@/features/payments/components/bits';
import { amountText } from '@/features/payments/format';
import { formatDay, formatPlainDate } from '@/lib/dates';
import { compareAmounts, formatAmount, isZero } from '@/lib/money';
import { monthName } from '../plan';
import { type MonthGroup, moneyOf, monthOf, sumMoney } from '../student';
import type { Installment } from '../types';
import { Amount, feeName } from './bits';
import { LineButton } from './LineButton';
import type { TypeName } from './SchoolYearCard';

type Actions = {
  canCorrect: boolean;
  typeName: TypeName;
  disabled: boolean;
  onCorrect: (id: string) => void;
};

/** The fees of one month: due date, what is paid, covered and left. */
export function MonthDetail({
  group,
  today,
  ...actions
}: Actions & { group: MonthGroup; today: string }) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const { left, label } = sumMoney(group.items, today);
  // With one fee, its line already says all of it.
  const several = group.items.length > 1;
  return (
    <div className="px-(--card-spacing) py-3" data-testid="fees-month-row" data-month={group.month}>
      <div className="flex items-start justify-between gap-3 pb-1">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium first-letter:uppercase">{monthName(group.month, locale)}</h3>
            {several && label && <LabelBadge label={label} />}
          </div>
          {group.dueDate && (
            <p className="text-muted-foreground">
              {t('student.dueBefore', { date: formatPlainDate(group.dueDate, locale) })}
            </p>
          )}
        </div>
        {several && (
          <p className="shrink-0 text-end">
            <strong className="font-medium">
              <Amount value={group.total} />
            </strong>
            {!isZero(left) && compareAmounts(left, group.total) < 0 && (
              <span className="block meta-line" data-testid="month-left">
                {t('student.left', { amount: amountText(left) })}
              </span>
            )}
          </p>
        )}
      </div>
      <ul className="divide-y">
        {group.items.map((i) => (
          <Line key={i.id} installment={i} showDue={!group.dueDate} {...actions} />
        ))}
      </ul>
    </div>
  );
}

function Line({
  installment: i,
  showDue,
  canCorrect,
  typeName,
  disabled,
  onCorrect,
}: Actions & {
  installment: Installment;
  /** The fees of the month have different due dates. */
  showDue: boolean;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const due = (date: string) => t('student.dueBefore', { date: formatPlainDate(date, locale) });
  const name = feeName({ nameFr: i.feeNameFr, nameAr: i.feeNameAr }, locale);
  const [latest] = i.corrections;
  const money = moneyOf(i);
  return (
    <li className="flex items-center gap-3 py-2.5" data-testid="installment">
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {name}
          {i.label && <LabelBadge label={i.label} />}
        </span>
        {!isZero(i.amount) && (
          <span className="block text-muted-foreground" data-testid="installment-money">
            {t('student.money', {
              paid: amountText(money.paid),
              covered: amountText(money.covered),
              left: amountText(money.left),
            })}
          </span>
        )}
        <span className="block text-muted-foreground">
          {latest ? (
            <>
              {t('student.corrected', {
                amount: `\u2066${formatAmount(i.corrections.at(-1)!.before)}\u2069`,
              })}
              <span className="block">
                <bdi>{t('student.correctedWhy', { reason: latest.reason })}</bdi>
                {latest.correctedBy && (
                  <>
                    {' · '}
                    {t('student.correctedBy', {
                      name: latest.correctedBy,
                      date: `\u2066${formatDay(latest.correctedAt)}\u2069`,
                    })}
                  </>
                )}
              </span>
            </>
          ) : i.discount ? (
            <>
              <bdi dir="ltr">
                {formatAmount(i.listAmount)} −{' '}
                {i.discount.rate
                  ? `${i.discount.rate.replace('.', ',')} %`
                  : formatAmount(i.discount.amount)}
              </bdi>{' '}
              ({typeName(i.discount.type)})
            </>
          ) : (
            t('student.listPrice')
          )}
        </span>
        {showDue && <span className="block text-muted-foreground">{due(i.dueDate)}</span>}
      </span>
      <Amount value={i.amount} />
      {canCorrect && i.allowedActions.includes('CORRECT') && (
        <LineButton
          label={t('student.correct')}
          name={t('student.correctNamed', {
            fee: name,
            month: monthName(monthOf(i), locale),
          })}
          disabled={disabled}
          onClick={() => onCorrect(i.id)}
          testId="installment-correct"
        />
      )}
    </li>
  );
}
