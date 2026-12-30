import { useLocale, useTranslations } from 'next-intl';
import { Section } from '@/components/Section';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { LevelDisc } from '@/features/enrollment/components/LevelDisc';
import { label } from '@/features/setup/catalog-label';
import { formatAmount } from '@/lib/money';
import { cn } from '@/lib/utils';
import { levelPrice, monthName } from '../plan';
import type { Fee, FeePlan, PlanLevel } from '../types';
import { Amount, feeName } from './bits';
import { EditButton } from './EditButton';

export function PriceTable({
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
    <Section title={t('table.title')} description={t('table.legend')} testId="fee-table">
      {levels.length === 0 ? (
        <p className="text-muted-foreground" data-testid="fee-table-no-level">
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
                <TableHead scope="col" className={cn(STICKY, 'align-bottom')}>
                  {t('table.fee')}
                </TableHead>
                {levels.map((l) => (
                  <TableHead
                    key={l.id}
                    scope="col"
                    className="h-auto min-w-28 py-3 text-end align-bottom whitespace-normal"
                  >
                    <span className="flex flex-col items-end gap-2">
                      {l.shortCode && <LevelDisc level={l.shortCode}>{l.shortCode}</LevelDisc>}
                      {label(l, locale)}
                    </span>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {plan.fees.map((fee) => (
                <TableRow key={fee.id} data-testid="fee-row" data-kind={fee.kind}>
                  <TableHead
                    scope="row"
                    className={cn(STICKY, 'h-auto py-3 font-normal whitespace-normal')}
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
    </Section>
  );
}

/** The fee name stays visible while the levels scroll under it. */
const STICKY = 'sticky start-0 z-1 min-w-36 bg-background ps-0 sm:min-w-52';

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
