import { CheckIcon, CircleAlertIcon, HourglassIcon, type LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';
import { amountText } from '@/features/payments/format';
import type { InstallmentLabel } from '@/features/payments/types';
import { editableAmount } from '@/lib/money';
import { cn } from '@/lib/utils';
import { monthName, shortMonthName } from '../plan';
import type { StripMonth } from '../year-strip';

const PAID = { icon: CheckIcon, box: 'border-success/45 bg-success/12 text-success' };
const COVERED = { icon: HourglassIcon, box: 'border-dashed border-success/70 text-success' };
const OPEN = { icon: null, box: 'border-input text-foreground' };
const LOOK: Record<InstallmentLabel, { icon: LucideIcon | null; box: string }> = {
  PAID,
  COVERED_BY_CHEQUE: COVERED,
  COVERED_BY_BILL: COVERED,
  COVERED_BY_BOTH: COVERED,
  LATE: {
    icon: CircleAlertIcon,
    box: 'border-destructive/45 bg-destructive/10 text-destructive',
  },
  PARTIAL: OPEN,
  UPCOMING: OPEN,
};
const LEGEND = Object.keys(LOOK) as InstallmentLabel[];
const COLUMNS = { min: 8, max: 12 };

/** What a paid month is called: on the payment page nothing is saved yet. */
function useLabelText(settling: boolean) {
  const t = useTranslations('fees');
  const tp = useTranslations('payments');
  return (label: InstallmentLabel) =>
    settling && label === 'PAID' ? t('strip.settled') : tp(`label.${label}`);
}

/**
 * The school year as one box per month: paid, covered, late or to come, with what is left. With `onSelect`
 * the boxes choose the month shown under them. The colour always comes with an icon or an amount.
 */
export function YearStrip({
  months,
  strip,
  today,
  name,
  withYear = false,
  settling = false,
  selected,
  onSelect,
  controls,
  testId = 'year-strip',
}: {
  /** The boxes to draw; one without an amount stays empty. */
  months: readonly string[];
  strip: readonly StripMonth[];
  /** `YYYY-MM-DD` in Tunis. */
  today: string;
  /** For screen readers: whose year it is. */
  name: string;
  withYear?: boolean;
  settling?: boolean;
  selected?: string | null;
  onSelect?: (month: string) => void;
  /** Id of what `onSelect` changes. */
  controls?: string;
  testId?: string;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const labelText = useLabelText(settling);
  const columns = Math.min(COLUMNS.max, Math.max(COLUMNS.min, months.length));
  return (
    <div className="@container">
      <ol
        aria-label={t('strip.name', { name })}
        style={{ '--months': columns } as CSSProperties}
        className="grid grid-cols-5 gap-1 @2xl:grid-cols-[repeat(var(--months),minmax(0,1fr))] @2xl:gap-1.5"
        data-testid={testId}
      >
        {months.map((month) => {
          const m = strip.find((x) => x.month === month);
          const full = monthName(month, locale);
          const settled = !!m?.label && LOOK[m.label].icon !== null && m.label !== 'LATE';
          const text = !m?.label
            ? t('strip.none', { month: full })
            : settled
              ? t('strip.done', {
                  month: full,
                  label: labelText(m.label),
                  amount: amountText(m.total),
                })
              : t('strip.open', {
                  month: full,
                  label: labelText(m.label),
                  left: amountText(m.left),
                  total: amountText(m.total),
                });
          const box = {
            className: cn(
              'relative flex h-13 w-full flex-col items-center justify-center overflow-hidden rounded-md border text-xs transition-colors duration-300',
              m?.label ? LOOK[m.label].box : 'border-dashed text-muted-foreground',
              onSelect &&
                'outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary/50',
            ),
            'data-testid': `strip-${month}`,
            'data-label': m?.label ?? undefined,
          };
          const content = (
            <>
              <span
                aria-hidden
                style={{ transform: `scaleX(${(m?.filled ?? 0) / 100})` }}
                className={cn(
                  'absolute inset-x-0 bottom-0 h-1 origin-left bg-success transition duration-300 ease-out rtl:origin-right',
                  // The whole box says it.
                  m?.filled === 100 && 'opacity-0',
                )}
              />
              <BoxText
                month={shortMonthName(month, locale, withYear)}
                current={month === today.slice(0, 7)}
                icon={m?.label ? LOOK[m.label].icon : null}
                amount={m?.label ? editableAmount(settled ? m.total : m.left) : null}
              />
            </>
          );
          return (
            <li key={month} aria-current={month === today.slice(0, 7) ? 'date' : undefined}>
              {onSelect && m ? (
                <button
                  type="button"
                  {...box}
                  aria-label={text}
                  aria-pressed={month === selected}
                  aria-controls={controls}
                  onClick={() => onSelect(month)}
                >
                  {content}
                </button>
              ) : (
                <div {...box}>
                  <span className="sr-only">{text}</span>
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function BoxText({
  month,
  current,
  icon: Icon,
  amount,
}: {
  month: string;
  current: boolean;
  icon: LucideIcon | null;
  amount: string | null;
}) {
  return (
    <span aria-hidden className="relative flex flex-col items-center leading-tight">
      <span
        className={cn(
          'flex items-center gap-0.5 @2xl:gap-1',
          current && 'underline @2xl:font-semibold',
        )}
      >
        {Icon && <Icon className="size-2.5 shrink-0 @2xl:size-3" />}
        {month}
      </span>
      {amount !== null && (
        <bdi dir="ltr" className="text-sm font-medium tabular-nums">
          {amount.replace(/\B(?=(\d{3})+(,|$))/g, '\u00a0')}
        </bdi>
      )}
    </span>
  );
}

/** What the boxes mean, for the states that are on the screen. */
export function StripLegend({
  strips,
  settling = false,
}: {
  strips: ReadonlyArray<readonly StripMonth[]>;
  settling?: boolean;
}) {
  const labelText = useLabelText(settling);
  const used = new Set(strips.flatMap((s) => s.map((m) => m.label)));
  const labels = LEGEND.filter((label) => used.has(label));
  if (labels.length === 0) return null;
  return (
    <ul
      aria-hidden
      className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
      data-testid="strip-legend"
    >
      {labels.map((label) => {
        const { icon: Icon, box } = LOOK[label];
        return (
          <li key={label} className="flex items-center gap-1.5">
            <span
              className={cn(
                'relative flex size-4 items-center justify-center overflow-hidden rounded-[4px] border',
                box,
                label === 'PARTIAL' &&
                  'after:absolute after:inset-s-0 after:bottom-0 after:h-1 after:w-1/2 after:bg-success',
              )}
            >
              {Icon && <Icon className="size-2.5" />}
            </span>
            {labelText(label)}
          </li>
        );
      })}
    </ul>
  );
}
