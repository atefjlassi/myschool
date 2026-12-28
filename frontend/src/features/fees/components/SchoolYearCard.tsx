import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useId, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { monthName } from '../plan';
import { groupByMonth } from '../student';
import type { DiscountType, Installment } from '../types';
import { openingMonth, stripMonths, yearStrip } from '../year-strip';
import { Amount } from './bits';
import { MonthDetail } from './MonthDetail';
import { StripLegend, YearStrip } from './YearStrip';

export type TypeName = (type: DiscountType, rank?: number | null) => string;

/** The money of a student's school year: what is late, the months, and the fees of the chosen month. */
export function SchoolYearCard({
  summary,
  installments,
  student,
  year,
  total,
  today,
  canCorrect,
  typeName,
  disabled,
  onCorrect,
}: {
  /** What is late, paid and left, and the actions. */
  summary: ReactNode;
  installments: readonly Installment[];
  student: string;
  year: string;
  total: string;
  today: string;
  canCorrect: boolean;
  typeName: TypeName;
  disabled: boolean;
  onCorrect: (id: string) => void;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const detailId = useId();
  const strip = yearStrip(installments, today);
  // Kept once open: a month that is corrected and no longer late stays on the screen.
  const [chosen, setChosen] = useState(() => openingMonth(strip, today));
  const month = strip.some((m) => m.month === chosen) ? chosen : openingMonth(strip, today);
  const group = groupByMonth(installments).find((g) => g.month === month);
  return (
    <Card data-testid="fees-installments" className="gap-0 pb-0">
      <CardContent className="flex flex-col gap-4 pb-4">{summary}</CardContent>
      <CardContent className="flex flex-col gap-3 border-t py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 className="font-heading text-base font-semibold">
            {t('student.installments')} <bdi dir="ltr">{year}</bdi>
          </h2>
          {strip.length > 0 ? (
            <p>
              <span className="text-muted-foreground">{t('student.total')}</span>{' '}
              <strong className="font-medium" data-testid="fees-total">
                <Amount value={total} />
              </strong>{' '}
              {t('dinars')}
            </p>
          ) : (
            <p className="text-muted-foreground">{t('student.none')}</p>
          )}
        </div>
        {strip.length > 0 && (
          <>
            <YearStrip
              months={stripMonths([strip])}
              strip={strip}
              today={today}
              name={student}
              selected={month}
              onSelect={setChosen}
              controls={detailId}
            />
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
              <StripLegend strips={[strip]} />
              <p className="text-xs text-muted-foreground">{t('student.openMonth')}</p>
            </div>
          </>
        )}
      </CardContent>
      {group && (
        <section
          id={detailId}
          aria-label={monthName(group.month, locale)}
          className="border-t bg-muted/35"
        >
          <MonthDetail
            group={group}
            today={today}
            canCorrect={canCorrect}
            typeName={typeName}
            disabled={disabled}
            onCorrect={onCorrect}
          />
        </section>
      )}
    </Card>
  );
}
