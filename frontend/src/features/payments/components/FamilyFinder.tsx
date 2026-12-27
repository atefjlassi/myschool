'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { PageTitle } from '@/components/PageTitle';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useHydrated } from '@/components/use-hydrated';
import { useBff } from '@/features/enrollment/use-bff';
import { Amount } from '@/features/fees/components/bits';
import { Link } from '@/i18n/navigation';
import { firstName, listJoin, ltr, personText } from '../format';
import { newPaymentHref } from '../links';
import type { FamilyAccountPage } from '../types';
import { BackLink, DangerNote, panel, useFamilyText } from './bits';
import { type SchoolOption, SchoolSelect } from './PaymentsHeader';

/** "Nouveau paiement", first step (F-105 screen 2, AC-2): a family or a former student. */
export function FamilyFinder({
  schools,
  schoolId,
  unknownFamily = false,
}: {
  schools: SchoolOption[];
  schoolId: string;
  /** The link named a family that has nothing here. */
  unknownFamily?: boolean;
}) {
  const t = useTranslations('payments');
  const locale = useLocale();
  const hydrated = useHydrated();
  const familyText = useFamilyText();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const text = q.trim();
  const found = useBff<FamilyAccountPage>(
    '/bff/family-accounts',
    text.length >= 2 ? { establishmentId: schoolId, q: text } : null,
    { delay: 300 },
  );
  useEffect(() => {
    if (hydrated) input.current?.focus();
  }, [hydrated]);
  const hint = 'px-5 py-4 text-gray-600 dark:text-gray-400';
  return (
    <div className="flex flex-col gap-4" data-testid="family-finder">
      <BackLink href={`/payments?${new URLSearchParams({ establishment: schoolId })}`}>
        {t('back')}
      </BackLink>
      <div className="flex flex-wrap items-center justify-between gap-3 page-banner">
        <PageTitle testId="new-payment-title">{t('new')}</PageTitle>
        <SchoolSelect schools={schools} schoolId={schoolId} hrefOf={(id) => newPaymentHref(id)} />
      </div>
      {unknownFamily && <DangerNote testId="unknown-family">{t('find.unknown')}</DangerNote>}
      <section className={panel}>
        <div className="flex flex-col gap-1.5 p-5">
          <Label htmlFor="family-search">{t('find.label')}</Label>
          <Input
            ref={input}
            id="family-search"
            type="search"
            dir="auto"
            autoComplete="off"
            maxLength={100}
            value={q}
            disabled={!hydrated}
            onChange={(e) => setQ(e.target.value)}
            aria-describedby="family-search-hint"
            data-testid="family-search"
          />
          <p id="family-search-hint" className="meta-line">
            {t('find.hint')}
          </p>
        </div>
        <div
          aria-live="polite"
          aria-busy={found.status === 'loading'}
          className="border-t border-gray-200 dark:border-gray-800"
        >
          {found.status === 'idle' && <p className={hint}>{t('list.min')}</p>}
          {found.status === 'loading' && <p className={hint}>{t('loading')}</p>}
          {found.status === 'error' && (
            <p role="alert" className="px-5 py-4 text-red-700 dark:text-red-400">
              {t('loadError')}
            </p>
          )}
          {found.status === 'expired' && (
            <p role="alert" className="px-5 py-4 text-red-700 dark:text-red-400">
              {t('effect.expired')}
            </p>
          )}
          {found.data && found.data.content.length === 0 && (
            <p className={hint} data-testid="family-none">
              {t('find.none')}
            </p>
          )}
          {found.data && found.data.content.length > 0 && (
            <ul className="divide-y divide-gray-200 dark:divide-gray-800">
              {found.data.content.map(({ family, guardians, former, left }) => (
                <li key={family.id}>
                  <Link
                    href={newPaymentHref(schoolId, family.id)}
                    prefetch={false}
                    className="flex min-h-14 items-center gap-3 px-5 py-3 outline-none hover:bg-gray-50 focus-visible:shadow-focus-ring dark:hover:bg-white/5"
                    data-testid="family-result"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <strong className="font-medium text-gray-800 dark:text-white/90">
                          {familyText(family)}
                        </strong>
                        {former && (
                          <Badge color="gray" size="sm">
                            {t('former')}
                          </Badge>
                        )}
                      </span>
                      <span className="block meta-line">
                        {family.students
                          .map((s) => `${firstName(s, locale)} ${ltr(s.matricule)}`)
                          .concat(
                            t('find.guardians', {
                              names: listJoin(
                                guardians.map((g) => personText(g, locale)),
                                locale,
                              ),
                            }),
                          )
                          .join(' · ')}
                      </span>
                    </span>
                    <span className="shrink-0 text-end">
                      <span className="block meta-line">{t('balance.left')}</span>
                      <strong className="font-semibold text-gray-800 dark:text-white/90">
                        <Amount value={left} />
                      </strong>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {found.data && found.data.page.totalPages > 1 && (
            <p className={hint}>{t('find.more', { total: found.data.page.totalElements })}</p>
          )}
        </div>
      </section>
    </div>
  );
}
