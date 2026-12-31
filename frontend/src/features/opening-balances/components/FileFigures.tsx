import { useLocale, useTranslations } from 'next-intl';
import { Figures } from '@/components/Figures';
import { formatMoney, sumAmounts } from '@/lib/money';

/** Students by result; their totals in TND are for the OWNER only (F-110 AC-22). */
export function FileFigures({
  owed,
  ahead,
  upToDate,
  open,
  isOwner,
}: {
  owed: readonly string[];
  ahead: readonly string[];
  upToDate: number;
  /** Still to correct or to answer; absent once saved. */
  open?: number;
  isOwner: boolean;
}) {
  const t = useTranslations('openingBalances');
  const locale = useLocale();
  return (
    <div className="flex flex-col gap-3" data-testid="opening-figures">
      <Figures
        figures={[
          { key: 'owed', label: t('kind.OWED'), value: owed.length, testId: 'opening-n-owed' },
          {
            key: 'ahead',
            label: t('kind.PAID_AHEAD'),
            value: ahead.length,
            testId: 'opening-n-ahead',
          },
          { key: 'none', label: t('kind.NONE'), value: upToDate, testId: 'opening-n-none' },
          ...(open === undefined
            ? []
            : [
                {
                  key: 'open',
                  label: t('check.open'),
                  value: open,
                  attention: true,
                  testId: 'opening-n-open',
                },
              ]),
        ]}
      />
      {isOwner && owed.length + ahead.length > 0 && (
        <p className="text-muted-foreground" data-testid="opening-totals">
          {t('check.totals', {
            owed: formatMoney(sumAmounts(owed), locale),
            ahead: formatMoney(sumAmounts(ahead), locale),
          })}
        </p>
      )}
    </div>
  );
}
