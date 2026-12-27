'use client';

import { CheckCircle2Icon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageTitle } from '@/components/PageTitle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { useStaffName } from '@/features/payments/components/bits';
import { MoneyEffectBox, useMoneyEffect } from '@/features/payments/components/effect';
import { coverText, groupLines, severalYears } from '@/features/payments/format';
import { useSetupAction } from '@/features/setup/use-setup-action';
import { PersonName } from '@/features/students/components/bits';
import { ListPager, pageHref } from '@/features/students/components/ListPager';
import { displayName, establishmentName } from '@/features/students/names';
import { Link } from '@/i18n/navigation';
import { formatPlainDate, todayInTunis } from '@/lib/dates';
import { formatMoney, isZero, sumAmounts } from '@/lib/money';
import { monthName } from '../plan';
import { addMonths, moneyOf, monthOf, pickMonth } from '../student';
import type { decideReview } from '../student-actions';
import type { FeeReview, FeeReviewPage } from '../types';
import { feeName, MonthSelect, Row } from './bits';
import { EndDiscountDialog } from './DiscountDialogs';
import { FeeFormDialog } from './effect';
import { Empty } from './FeePlanView';
import { DiscountValueText } from './StudentFeesView';

type Decision = 'KEEP' | 'END' | 'APPLY' | 'REOPEN';
/** What was just decided; `KEEP` can be undone while the message is there. */
type Done = { name: string; undo: { establishmentId: string; id: string; version: number } | null };

/** Later months already paid or covered (F-105 AC-31). */
const isPaid = (type: FeeReview['type']) => type.startsWith('PAID_AFTER_');

/** The words of the two buttons, by what is to decide. */
function words(type: FeeReview['type']) {
  if (type === 'STAFF_MARK_ADDED') return { keep: 'noStaff', act: 'apply' } as const;
  if (type === 'DUE_AFTER_LEVEL_CHANGE') return { keep: 'keepPrice', act: 'endPrice' } as const;
  if (isPaid(type)) return { keep: 'keepPaid', act: 'release' } as const;
  return type.startsWith('DUE_')
    ? ({ keep: 'keepDue', act: 'endDue' } as const)
    : ({ keep: 'keepDiscount', act: 'endDiscount' } as const);
}

/**
 * "À vérifier" (F-104 AC-30, rule 4; screen 6): discounts whose reason is gone, past amounts, and
 * later months already paid (F-105 AC-31, screen 8c).
 * Nothing changes until OWNER or DIRECTOR decides.
 */
export function FeeReviewsView({
  tenantId,
  reviews,
  months,
  showEstablishment,
  readOnly,
  action,
}: {
  tenantId: string;
  /** `null`: not a page of this user. */
  reviews: FeeReviewPage | null;
  /** Months by school year. */
  months: Record<string, string[]>;
  showEstablishment: boolean;
  /** Suspended organization. */
  readOnly: boolean;
  action: typeof decideReview;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const hydrated = useHydrated();
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const { pending, failure, run, setFailure } = useSetupAction();

  if (!reviews) return <Empty testId="reviews-restricted" title={t('review.restricted')} />;

  const opened = reviews.content.find((r) => r.id === openedId) ?? null;
  const nameOf = (r: FeeReview) => displayName(r.student, locale, 'natural').text;

  function decide(review: FeeReview, decision: Decision, fromMonth?: string) {
    const establishmentId = review.establishment.id;
    setDone(null);
    run(
      () =>
        action({
          tenantId,
          establishmentId,
          feeReviewId: review.id,
          version: review.version,
          decision,
          fromMonth,
        }),
      {
        fresh: true,
        onSuccess: (r) => {
          setOpenedId(null);
          setDone({
            name: nameOf(review),
            undo:
              decision === 'KEEP' && r.ok
                ? { establishmentId, id: review.id, version: r.version }
                : null,
          });
        },
      },
    );
  }

  function undo({ establishmentId, id, version }: NonNullable<Done['undo']>) {
    run(() => action({ tenantId, establishmentId, feeReviewId: id, version, decision: 'REOPEN' }), {
      fresh: true,
      onSuccess: () => setDone(null),
    });
  }

  const dialog = {
    pending,
    failure,
    onClose: () => setOpenedId(null),
  };

  return (
    <div className="flex flex-col gap-5" data-testid="reviews-page">
      <div className="page-banner">
        <PageTitle testId="reviews-title">{t('review.title')}</PageTitle>
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('review.intro')}</p>
      </div>
      {done && (
        <div
          role="status"
          data-testid="review-done"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-300"
        >
          <CheckCircle2Icon aria-hidden className="size-4 shrink-0" />
          <span className="flex-1">
            {t(done.undo ? 'review.kept' : 'review.decided', { name: done.name })}
          </span>
          {done.undo && (
            <Button
              variant="outline"
              size="sm"
              className="max-md:h-11"
              disabled={pending}
              onClick={() => undo(done.undo!)}
              data-testid="review-undo"
            >
              {t('review.undo')}
            </Button>
          )}
        </div>
      )}
      {!opened && <ActionErrorMessage code={failure?.code} testId="review-error" />}

      {reviews.content.length === 0 ? (
        <Empty testId="reviews-empty" title={t('review.empty')} />
      ) : (
        <ul className="divide-y divide-gray-200 rounded-2xl border border-gray-200 bg-white px-4 shadow-theme-xs sm:px-5 dark:divide-gray-800 dark:border-gray-800 dark:bg-white/3">
          {reviews.content.map((r) => (
            <Item
              key={r.id}
              review={r}
              showEstablishment={showEstablishment}
              disabled={!hydrated || pending}
              onKeep={readOnly ? undefined : () => decide(r, 'KEEP')}
              onAct={() => {
                setFailure(null);
                setDone(null);
                setOpenedId(r.id);
              }}
            />
          ))}
        </ul>
      )}
      {reviews.content.some((r) => isPaid(r.type)) && (
        <p className="text-sm text-gray-600 dark:text-gray-400" data-testid="review-paid-help">
          {t('review.paidHelp')}
        </p>
      )}
      <ListPager page={reviews.page} hrefFor={(n) => pageHref('/fee-reviews', {}, n)} />

      {opened &&
        (opened.type === 'STAFF_MARK_ADDED' ? (
          <ApplyDialog
            {...dialog}
            key={opened.id}
            name={nameOf(opened)}
            months={months[opened.academicYearId] ?? []}
            wanted={opened.eventDate?.slice(0, 7)}
            onSubmit={(from) => decide(opened, 'APPLY', from)}
          />
        ) : opened.discount ? (
          <EndDiscountDialog
            {...dialog}
            key={opened.id}
            feeRef={{
              establishmentId: opened.establishment.id,
              academicYearId: opened.academicYearId,
              studentId: opened.student.id,
            }}
            discount={opened.discount}
            name={nameOf(opened)}
            months={months[opened.academicYearId] ?? []}
            onSubmit={(from) => decide(opened, 'END', from)}
          />
        ) : isPaid(opened.type) ? (
          <ReleaseDialog
            {...dialog}
            key={opened.id}
            review={opened}
            onSubmit={() => decide(opened, 'END')}
          />
        ) : (
          <DueDialog {...dialog} review={opened} onSubmit={() => decide(opened, 'END')} />
        ))}
    </div>
  );
}

function Item({
  review: r,
  showEstablishment,
  disabled,
  onKeep,
  onAct,
}: {
  review: FeeReview;
  showEstablishment: boolean;
  disabled: boolean;
  /** Missing: read-only. */
  onKeep?: () => void;
  onAct: () => void;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const { keep, act } = words(r.type);
  const name = displayName(r.student, locale, 'natural').text;
  const total = sumAmounts(r.installments.map((i) => i.amount));
  const paid = isPaid(r.type);
  const button = (word: typeof keep | typeof act, onClick: () => void, red: boolean) => (
    <Button
      variant="outline"
      size="sm"
      className={
        red
          ? 'border-red-300 text-red-700 hover:bg-red-50 hover:text-red-700 max-md:h-11 dark:border-red-500/40 dark:text-red-400'
          : 'max-md:h-11'
      }
      disabled={disabled}
      aria-label={t('review.named', { action: t(`review.${word}`), name })}
      onClick={onClick}
      data-testid={word === keep ? 'review-keep' : 'review-act'}
    >
      {t(`review.${word}`)}
    </Button>
  );
  return (
    <li
      className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4"
      data-testid="review-item"
      data-type={r.type}
    >
      <div className="min-w-0 flex-1 basis-64 text-sm text-gray-600 dark:text-gray-400">
        <Link
          href={`/student-fees/${r.establishment.id}/${r.academicYearId}/${r.student.id}`}
          prefetch={false}
          className="text-brand-600 hover:underline dark:text-brand-400"
        >
          <PersonName names={r.student} order="natural" context="table" className="font-medium" />
        </Link>
        {paid && (
          <Badge color="warning" size="sm" className="ms-2" data-testid="review-paid">
            {t('review.paidTag')}
          </Badge>
        )}
        {(r.student.className || showEstablishment) && (
          <span className="block">
            {r.student.className && <bdi dir="ltr">{r.student.className}</bdi>}
            {r.student.className && showEstablishment && ' · '}
            {showEstablishment && establishmentName(r.establishment, locale)}
          </span>
        )}
        <span className="block text-gray-800 dark:text-white/90">
          {paid ? (
            <PaidEvent review={r} />
          ) : (
            t(`review.why.${r.type}`, {
              date: r.eventDate ? formatPlainDate(r.eventDate, locale) : '—',
            })
          )}
        </span>
        {paid && <PaidSummary review={r} />}
        {r.discount && (
          <span className="block" data-testid="review-discount">
            {t(`type.${r.discount.type}`)}{' '}
            <DiscountValueText rate={r.discount.rate} amount={r.discount.amount} />
          </span>
        )}
        {!paid && r.installments.length > 0 && (
          <span className="block" data-testid="review-due">
            {[...new Set(r.installments.map(monthOf))]
              .sort()
              .map((m) => monthName(m, locale, false))
              .join(', ')}{' '}
            · <strong className="font-semibold">{formatMoney(total, locale)}</strong>
          </span>
        )}
      </div>
      {onKeep && (
        <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">
          {button(keep, onKeep, false)}
          {button(act, onAct, act === 'endDiscount' || act === 'endDue' || paid)}
        </div>
      )}
    </li>
  );
}

/** "Archivé le 18 décembre 2026 par Hela Zouari." */
function PaidEvent({ review: r }: { review: FeeReview }) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const staff = useStaffName();
  const date = r.eventDate ? formatPlainDate(r.eventDate, locale) : '—';
  const event =
    r.type === 'PAID_AFTER_DEPARTURE' && r.movedAway
      ? t('review.movedAway', { date })
      : t(`review.why.${r.type}`, { date });
  return r.createdBy
    ? t('review.eventBy', { event, name: staff(r.createdBy) })
    : t('review.event', { event });
}

/** The months with their money. After a rejected cheque, something is due on them again (AC-20). */
function PaidSummary({ review: r }: { review: FeeReview }) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const list = (of: 'received' | 'left') => {
    const lines = r.installments
      .map((i) => ({ ...i, studentId: r.student.id, full: null, amount: moneyOf(i)[of] }))
      .filter((l) => !isZero(l.amount));
    return lines.length > 0
      ? coverText(groupLines(lines, locale), () => '', locale, severalYears(lines))
      : null;
  };
  const received = list('received');
  const left = list('left');
  return (
    <>
      {received && (
        <span className="block" data-testid="review-paid-months">
          {t('review.paidList', { list: received })}{' '}
          <strong className="font-semibold text-gray-800 dark:text-white/90">
            {formatMoney(sumAmounts(r.installments.map((i) => moneyOf(i).received)), locale)}
          </strong>
        </span>
      )}
      {left && (
        <span className="block" data-testid="review-paid-left">
          {t('review.leftList', { list: left })}
        </span>
      )}
    </>
  );
}

type DialogProps = {
  pending: boolean;
  failure: { code?: string; fieldErrors?: Record<string, string> } | null;
  onClose: () => void;
};

/** `APPLY`: the family was marked by another school, the staff discount starts here too. */
function ApplyDialog({
  name,
  months,
  wanted,
  pending,
  failure,
  onSubmit,
  onClose,
}: DialogProps & {
  name: string;
  months: string[];
  /** First month of the mark. */
  wanted?: string;
  onSubmit: (from: string) => void;
}) {
  const t = useTranslations('fees');
  const [from, setFrom] = useState(() =>
    pickMonth(months, wanted ?? addMonths(todayInTunis().slice(0, 7), 1)),
  );
  const [dirty, setDirty] = useState(false);
  return (
    <FeeFormDialog
      testId="apply-staff"
      title={t('review.applyTitle', { name })}
      confirmLabel={t('review.apply')}
      pending={pending}
      dirty={dirty}
      failure={failure}
      knownFields={['fromMonth']}
      onSubmit={() => onSubmit(from)}
      onClose={onClose}
    >
      <MonthSelect
        id="apply-from"
        label={t('review.applyFrom')}
        value={from}
        months={months}
        onChange={(m) => {
          setDirty(true);
          setFrom(m);
        }}
        hint={t('review.applyHelp')}
        error={failure?.fieldErrors?.fromMonth}
      />
    </FeeFormDialog>
  );
}

/** "Libérer" (F-105 AC-30, AC-31): what it does to the balance of the family, before confirming. */
function ReleaseDialog({
  review,
  pending,
  failure,
  onSubmit,
  onClose,
}: DialogProps & { review: FeeReview; onSubmit: () => void }) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const effect = useMoneyEffect(
    review.establishment.id,
    { action: 'RELEASE_REVIEW', feeReviewId: review.id },
    review.version,
  );
  return (
    <FeeFormDialog
      testId="release-review"
      title={t('review.releaseTitle')}
      description={displayName(review.student, locale, 'natural').text}
      confirmLabel={effect.effect?.blockedBy ? null : t('review.release')}
      dismissLabel={t('close')}
      destructive
      pending={pending}
      blocked={!effect.ok}
      dirty={false}
      failure={failure}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <div className="text-sm text-gray-600 dark:text-gray-400">
        <PaidSummary review={review} />
      </div>
      <p className="text-sm">
        {t(
          review.type === 'PAID_AFTER_LEVEL_CHANGE'
            ? 'review.releaseLevelBody'
            : 'review.releaseBody',
        )}
      </p>
      <MoneyEffectBox state={effect} students={[]} />
    </FeeFormDialog>
  );
}

/** Past amounts: cancelled, or at the price of the new level. Listed before the button. */
function DueDialog({
  review,
  pending,
  failure,
  onSubmit,
  onClose,
}: DialogProps & { review: FeeReview; onSubmit: () => void }) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const newPrice = review.type === 'DUE_AFTER_LEVEL_CHANGE';
  // Paid since: the money becomes credit, so its effect is shown as well (F-105 AC-31).
  const hasMoney = review.installments.some((i) => !isZero(moneyOf(i).received));
  const effect = useMoneyEffect(
    review.establishment.id,
    hasMoney ? { action: 'RELEASE_REVIEW', feeReviewId: review.id } : null,
    review.version,
  );
  return (
    <FeeFormDialog
      testId="end-due"
      title={t('review.named', {
        action: newPrice ? t('review.endPrice') : t('review.endDue'),
        name: displayName(review.student, locale, 'natural').text,
      })}
      description={
        newPrice
          ? t('review.endPriceBody')
          : t(`review.why.${review.type}`, {
              date: review.eventDate ? formatPlainDate(review.eventDate, locale) : '—',
            })
      }
      confirmLabel={newPrice ? t('review.endPrice') : t('review.endDueConfirm')}
      destructive={!newPrice}
      pending={pending}
      blocked={hasMoney && !effect.ok}
      dirty={false}
      failure={failure}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <section
        data-testid="due-list"
        className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm dark:border-gray-800 dark:bg-white/3"
      >
        <h3 className="font-semibold text-gray-800 dark:text-white/90">{t('review.dueList')}</h3>
        <dl className="flex flex-col gap-1.5">
          {review.installments.map((i) => (
            <Row
              key={i.id}
              label={`${monthName(monthOf(i), locale)} · ${feeName({ nameFr: i.feeNameFr, nameAr: i.feeNameAr }, locale)}`}
            >
              {formatMoney(i.amount, locale)}
            </Row>
          ))}
          <Row label={t('review.dueTotal')} testId="due-total">
            <strong className="font-semibold">
              {formatMoney(sumAmounts(review.installments.map((i) => i.amount)), locale)}
            </strong>
          </Row>
        </dl>
      </section>
      <MoneyEffectBox state={effect} students={[]} />
    </FeeFormDialog>
  );
}
