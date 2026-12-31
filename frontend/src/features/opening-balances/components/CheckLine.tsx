'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ChoiceLabel } from '@/components/ChoiceLabel';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { monthName } from '@/features/fees/plan';
import { amountText, isolate } from '@/features/payments/format';
import { MatriculeText } from '@/features/students/components/bits';
import { displayName } from '@/features/students/names';
import { isZero, sumAmounts } from '@/lib/money';
import type { Balance } from '../calculation';
import { calculationOf, type Group, isReadable, type Line, type Problem } from '../draft';
import { lineId, useLineName } from './FileCheck';
import { KindBadge } from './parts';

function BalanceText({ balance }: { balance: Balance | undefined }) {
  if (balance === undefined) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-2" data-testid="opening-result">
      <KindBadge kind={balance?.kind ?? null} />
      {balance && <strong className="font-semibold">{amountText(balance.amount)}</strong>}
    </span>
  );
}

/** "4 × 280,000 − 560,000 reçus − 840,000 d'avance". */
function Calculation({ line }: { line: Line }) {
  const t = useTranslations('openingBalances');
  const { months, monthly, received, otherOwed, paidAhead } = calculationOf(line);
  const total = sumAmounts(received);
  return (
    <span className="tabular-nums" data-testid="opening-calculation">
      {[
        t('check.months', { n: months, amount: amountText(monthly) }),
        otherOwed && !isZero(otherOwed) && t('check.plusOther', { amount: amountText(otherOwed) }),
        !isZero(total) && t('check.lessReceived', { amount: amountText(total) }),
        paidAhead && !isZero(paidAhead) && t('check.lessAhead', { amount: amountText(paidAhead) }),
      ]
        .filter(Boolean)
        .join(' ')}
    </span>
  );
}

/** A line of the file: who, what is wrong or what it gives, and what the user can do. */
export function CheckLine({
  line,
  group,
  problems,
  result,
  firstMonth,
  disabled,
  onPatch,
}: {
  line: Line;
  group: Group;
  problems: readonly Problem[];
  result: Balance | undefined;
  firstMonth: string;
  disabled: boolean;
  onPatch: (changes: Partial<Line>) => void;
}) {
  const t = useTranslations('openingBalances');
  const locale = useLocale();
  const name = useLineName()(line);
  const id = lineId(line);
  const cellName = (key: string) =>
    /^\d/.test(key)
      ? t('check.cell.month', { month: monthName(key, locale) })
      : t(`check.cell.${key as 'monthly'}`, { month: monthName(firstMonth, locale) });
  const toCorrect = line.cells.filter((c) => c.unreadable);
  const kept = group === 'existing' && line.empty;

  return (
    <li
      id={id}
      className="grid scroll-mt-24 items-center gap-x-4 gap-y-2 py-3 md:grid-cols-[1.2fr_1.8fr_1.5fr]"
      data-testid="opening-file-line"
      data-line={line.number}
    >
      <span className="flex min-w-0 flex-col">
        <strong className="font-medium">
          <bdi>{name}</bdi>
        </strong>
        <span className="text-sm text-muted-foreground">
          {t('check.line', { n: line.number })} · <MatriculeText value={line.matricule || '?'} />
        </span>
      </span>

      <span className="flex min-w-0 flex-col gap-1">
        {line.leftOut ? (
          <span className="text-muted-foreground">{t('check.isLeftOut')}</span>
        ) : problems.length > 0 ? (
          problems.map((p) => (
            <span key={p} className="text-destructive" data-testid="opening-problem">
              {t(`check.problem.${p}`, {
                written: isolate(line.name),
                known: line.student ? isolate(displayName(line.student, locale).text) : '',
              })}
            </span>
          ))
        ) : group === 'existing' && line.current ? (
          <>
            <span className="flex flex-wrap items-center gap-2">
              {t('check.before')} <BalanceText balance={line.current} />
            </span>
            <span className="flex flex-wrap items-center gap-2">
              {t('check.inFile')}{' '}
              {kept ? (
                <span className="text-muted-foreground">{t('check.nothingWritten')}</span>
              ) : (
                <BalanceText balance={result} />
              )}
            </span>
          </>
        ) : (
          <Calculation line={line} />
        )}
        {group === 'fix' &&
          !line.leftOut &&
          toCorrect.map((c) => (
            <label key={c.key} className="flex flex-wrap items-center gap-2">
              <span className="text-sm">{cellName(c.key)}</span>
              <Input
                dir="ltr"
                inputMode="decimal"
                autoComplete="off"
                className="w-32 text-end tabular-nums"
                value={c.text}
                disabled={disabled}
                aria-invalid={isReadable(c) ? undefined : true}
                onChange={(e) =>
                  onPatch({
                    cells: line.cells.map((x) =>
                      x.key === c.key ? { ...x, text: e.target.value } : x,
                    ),
                  })
                }
                data-testid={`opening-cell-${c.key}`}
              />
            </label>
          ))}
      </span>

      <span className="flex flex-wrap items-center gap-2 md:justify-end">
        {group === 'fix' && !line.leftOut && line.otherName && line.student && (
          <ChoiceLabel look="chip">
            <Checkbox
              name={`${id}-name`}
              checked={line.nameOk}
              disabled={disabled}
              onCheckedChange={(on) => onPatch({ nameOk: on === true })}
              data-testid="opening-name-ok"
            />
            {t('check.sameStudent')}
          </ChoiceLabel>
        )}
        {group === 'fix' && !line.leftOut && problems.length === 0 && (
          <BalanceText balance={result} />
        )}
        {group === 'empty' && (
          <RadioGroup
            className="flex w-auto flex-wrap gap-2"
            aria-label={t('check.answerFor', { name })}
            name={`${id}-answer`}
            value={line.answer ?? ''}
            disabled={disabled}
            onValueChange={(answer) => onPatch({ answer: answer as Line['answer'] })}
          >
            {(['UP_TO_DATE', 'NOTHING_PAID'] as const).map((answer) => (
              <ChoiceLabel key={answer} look="chip">
                <RadioGroupItem value={answer} data-testid={`opening-answer-${answer}`} />
                {t(`check.answer.${answer}`)}
              </ChoiceLabel>
            ))}
          </RadioGroup>
        )}
        {group === 'existing' && !kept && (
          <ChoiceLabel look="chip">
            <Checkbox
              name={`${id}-replace`}
              checked={line.replace}
              disabled={disabled}
              onCheckedChange={(on) => onPatch({ replace: on === true })}
              data-testid="opening-replace"
            />
            {t('check.replace')}
          </ChoiceLabel>
        )}
        {group === 'ready' && <BalanceText balance={result} />}
        {(group === 'fix' || group === 'leftOut') && (
          <Button
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => onPatch({ leftOut: !line.leftOut })}
            aria-label={t(line.leftOut ? 'check.takeBackNamed' : 'check.leaveOutNamed', { name })}
            data-testid="opening-leave-out"
          >
            {t(line.leftOut ? 'check.takeBack' : 'check.leaveOut')}
          </Button>
        )}
      </span>
    </li>
  );
}
