'use client';

import { XIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { PersonName, PhoneText } from '@/features/students/components/bits';
import { familyLastName } from '@/features/students/names';
import { normalizePhone } from '@/features/students/phone';
import { type Family, phoneOf, type Row } from './model';
import { Ar } from './rows';

/** A family of several children, or one MySchool already knows (F-109 AC-7, AC-8). */
export function FamilyRows({
  family,
  onSeparate,
}: {
  family: Family;
  onSeparate: (row: Row) => void;
}) {
  const t = useTranslations('import');
  const locale = useLocale();
  const { rows, known } = family;
  const head = rows.find((r) => phoneOf(r)) ?? rows[0];
  const primary = known?.guardians.find((g) => g.primary) ?? known?.guardians[0];
  const second = normalizePhone(head.secondPhone);
  return (
    <li className="flex flex-col gap-2 px-4 py-4 text-sm sm:px-5" data-testid="import-family">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="font-semibold text-gray-800 dark:text-white/90">
          {t('family.name')}{' '}
          {known ? <bdi>{familyLastName(primary, locale)}</bdi> : <Ar>{head.lastName}</Ar>}
        </strong>
        {known && (
          <Badge color="success" size="sm">
            {t('row.known')}
          </Badge>
        )}
      </div>
      <p className="text-gray-600 dark:text-gray-400">
        {known && primary ? (
          <>
            <PersonName names={primary} order="natural" context="table" /> · {t('family.unchanged')}
          </>
        ) : (
          <>
            {t('row.father')} : <Ar>{`${head.father} ${head.lastName}`}</Ar>
            {phoneOf(head) && (
              <>
                {' · '}
                <PhoneText phone={phoneOf(head)} />
              </>
            )}
            {second && (
              <>
                {' · '}
                {t('row.secondPhone')} <PhoneText phone={second} />
              </>
            )}
          </>
        )}
      </p>
      <ul className="flex flex-wrap gap-2">
        {rows.map((r) => (
          <li
            key={r.number}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-gray-100 ps-3 pe-1 dark:bg-white/10"
          >
            <Ar>{r.firstName}</Ar>
            <button
              type="button"
              aria-label={t('family.separate', { name: r.firstName })}
              title={t('row.separate')}
              onClick={() => onSeparate(r)}
              data-testid="family-separate"
              className="inline-flex size-8 items-center justify-center rounded-md text-gray-600 outline-none hover:text-gray-800 focus-visible:shadow-focus-ring dark:hover:text-white"
            >
              <XIcon aria-hidden className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </li>
  );
}
