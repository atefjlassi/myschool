'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Notice } from '@/components/Notice';
import { PageHeader } from '@/components/PageHeader';
import { PageTitle } from '@/components/PageTitle';
import { SearchInput } from '@/components/SearchInput';
import { Badge } from '@/components/ui/badge';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { useHydrated } from '@/components/use-hydrated';
import { useBff } from '@/features/enrollment/use-bff';
import { Amount } from '@/features/fees/components/bits';
import { Link } from '@/i18n/navigation';
import { firstName, listJoin, ltr, personText } from '../format';
import { newPaymentHref } from '../links';
import type { FamilyAccountPage } from '../types';
import { BackLink, DangerNote, useFamilyText } from './bits';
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
  const hint = 'text-muted-foreground';
  return (
    <div className="flex flex-col gap-6" data-testid="family-finder">
      <BackLink
        href={`/payments?${new URLSearchParams({ establishment: schoolId })}`}
        current={t('new')}
      >
        {t('back')}
      </BackLink>
      <PageHeader>
        <PageTitle testId="new-payment-title">{t('new')}</PageTitle>
        <SchoolSelect schools={schools} schoolId={schoolId} hrefOf={(id) => newPaymentHref(id)} />
      </PageHeader>
      {unknownFamily && <DangerNote testId="unknown-family">{t('find.unknown')}</DangerNote>}
      <div className="flex min-w-0 flex-col gap-4">
        <Field>
          <FieldLabel htmlFor="family-search">{t('find.label')}</FieldLabel>
          <SearchInput
            ref={input}
            id="family-search"
            maxLength={100}
            value={q}
            disabled={!hydrated}
            onChange={(e) => setQ(e.target.value)}
            aria-describedby="family-search-hint"
            data-testid="family-search"
          />
          <FieldDescription id="family-search-hint">{t('find.hint')}</FieldDescription>
        </Field>
        <div aria-live="polite" aria-busy={found.status === 'loading'}>
          {found.status === 'idle' && <p className={hint}>{t('list.min')}</p>}
          {found.status === 'loading' && <p className={hint}>{t('loading')}</p>}
          {found.status === 'error' && (
            <Notice tone="destructive" role="alert">
              {t('loadError')}
            </Notice>
          )}
          {found.status === 'expired' && (
            <Notice tone="destructive" role="alert">
              {t('effect.expired')}
            </Notice>
          )}
          {found.data && found.data.content.length === 0 && (
            <EmptyState title={t('find.none')} testId="family-none" />
          )}
          {found.data && found.data.content.length > 0 && (
            <ul className="divide-y border-t">
              {found.data.content.map(({ family, guardians, former, left }) => (
                <li key={family.id}>
                  <Link
                    href={newPaymentHref(schoolId, family.id)}
                    prefetch={false}
                    className="flex items-center gap-3 py-4 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                    data-testid="family-result"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <strong className="text-base font-medium">{familyText(family)}</strong>
                        {former && <Badge variant="secondary">{t('former')}</Badge>}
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
                      <strong className="font-medium">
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
      </div>
    </div>
  );
}
