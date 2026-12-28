'use client';

import { XIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
    <li className="flex flex-col gap-2 p-4" data-testid="import-family">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="font-medium">
          {t('family.name')}{' '}
          {known ? <bdi>{familyLastName(primary, locale)}</bdi> : <Ar>{head.lastName}</Ar>}
        </strong>
        {known && <Badge variant="success">{t('row.known')}</Badge>}
      </div>
      <p className="text-muted-foreground">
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
          <li key={r.number} className="inline-flex items-center gap-1 rounded-lg border ps-3">
            <Ar>{r.firstName}</Ar>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('family.separate', { name: r.firstName })}
              title={t('row.separate')}
              onClick={() => onSeparate(r)}
              data-testid="family-separate"
            >
              <XIcon aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
    </li>
  );
}
