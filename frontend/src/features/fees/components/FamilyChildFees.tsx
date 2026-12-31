import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { EnrollmentText } from '@/features/enrollment/components/bits';
import { LevelDisc } from '@/features/enrollment/components/LevelDisc';
import { OpeningBalanceNote } from '@/features/opening-balances/components/OpeningBalanceNote';
import { amountText } from '@/features/payments/format';
import { MatriculeText, PersonName, StatusBadge } from '@/features/students/components/bits';
import { displayName, establishmentName, initials } from '@/features/students/names';
import { Link } from '@/i18n/navigation';
import { isZero } from '@/lib/money';
import type { FamilyFeeChild } from '../types';
import type { StripMonth } from '../year-strip';
import { DiscountValueText } from './StudentFeesView';
import { YearStrip } from './YearStrip';

/** "reste 1 830,000 / sur 2 950,000". */
function LeftOf({ left, total }: { left?: string | null; total: string }) {
  const t = useTranslations('fees');
  return (
    <span className="sm:text-end" data-testid="family-left">
      <strong className="font-medium">
        {t('student.left', { amount: amountText(left ?? total) })}
      </strong>
      {left && !isZero(total) && (
        <span className="block text-muted-foreground">
          {t('family.of', { amount: amountText(total) })}
        </span>
      )}
    </span>
  );
}

/** A child on the family page: who, what is left, and the months of the year. */
export function FamilyChildFees({
  child: c,
  strip,
  months,
  today,
}: {
  child: FamilyFeeChild;
  /** Absent: another school, no fees, or the months did not load. */
  strip?: readonly StripMonth[];
  /** Of the whole family: the boxes of the children line up. */
  months: readonly string[];
  today: string;
}) {
  const t = useTranslations('fees');
  const locale = useLocale();
  const school = establishmentName(c.establishment, locale);
  const name = displayName(c, locale, 'natural').text;
  return (
    <li className="flex flex-col gap-3 py-5 first:pt-0" data-testid="family-fee-child">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-60 items-center gap-3 max-sm:basis-full">
          <LevelDisc level={c.currentEnrollment?.level.shortCode}>{initials(c, locale)}</LevelDisc>
          <div className="min-w-0">
            <span className="flex flex-wrap items-center gap-2 font-medium">
              {c.inScope && c.id ? (
                <Link
                  href={`/students/${c.id}`}
                  prefetch={false}
                  className="inline-flex items-center underline-offset-4 hover:underline max-md:-my-3 max-md:min-h-11"
                  data-testid="family-child-link"
                >
                  <PersonName names={c} order="natural" context="table" />
                </Link>
              ) : (
                <PersonName names={c} order="natural" context="table" />
              )}
              {c.inScope && c.status === 'ARCHIVED' && <StatusBadge status="ARCHIVED" />}
              {c.currentEnrollment && <EnrollmentText enrollment={c.currentEnrollment} />}
            </span>
            <span className="flex flex-wrap gap-x-3 text-muted-foreground">
              {c.inScope && c.matricule && <MatriculeText value={c.matricule} />}
              <span>{school}</span>
              {c.inScope && c.state === 'CHARGED' && c.discount && (
                <span>
                  {t(`type.${c.discount.type}`)}{' '}
                  <DiscountValueText rate={c.discount.rate} amount={c.discount.amount} />
                </span>
              )}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-4 max-sm:w-full max-sm:justify-between">
          <ChildMoney child={c} />
          {c.inScope && c.id && c.state && (
            <Link
              href={`/students/${c.id}?tab=fees`}
              prefetch={false}
              aria-label={t('family.detailNamed', { name })}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
              data-testid="family-fee-detail"
            >
              {t('family.detail')}
            </Link>
          )}
        </div>
      </div>
      {c.inScope && c.openingBalance && <OpeningBalanceNote balance={c.openingBalance} />}
      {strip && strip.length > 0 && (
        <YearStrip months={months} strip={strip} today={today} name={name} />
      )}
      {(c.formerSchools ?? []).map((f) => {
        const former = establishmentName(f.establishment, locale);
        return (
          <div
            key={f.academicYearId}
            className="flex w-full items-center gap-4 text-muted-foreground"
            data-testid="family-fee-former"
          >
            <span className="min-w-0 flex-1">{t('family.former', { school: former })}</span>
            <LeftOf left={f.left} total={f.total} />
            <Link
              href={`/student-fees/${f.establishment.id}/${f.academicYearId}/${c.id}`}
              prefetch={false}
              aria-label={t('family.formerNamed', { name, school: former })}
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {t('family.detail')}
            </Link>
          </div>
        );
      })}
    </li>
  );
}

function ChildMoney({ child: c }: { child: FamilyFeeChild }) {
  const t = useTranslations('fees');
  const quiet = (text: string, testId?: string) => (
    <span className="text-muted-foreground" data-testid={testId}>
      {text}
    </span>
  );
  if (!c.inScope) return quiet(t('family.other'), 'family-fee-other');
  if (!c.state) return quiet(t('family.notEnrolled'));
  if (c.state === 'PLAN_NOT_ACTIVE') return quiet(t('family.draft'));
  return (
    <span className="flex items-center gap-2">
      {c.state === 'PRICE_MISSING' && <Badge variant="warning">{t('student.priceMissing')}</Badge>}
      <LeftOf left={c.left} total={c.total ?? '0.000'} />
    </span>
  );
}
