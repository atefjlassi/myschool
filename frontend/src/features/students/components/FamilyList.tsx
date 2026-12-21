import { PlusIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PageTitle } from '@/components/PageTitle';
import { Link } from '@/i18n/navigation';
import { familyLastName } from '../names';
import type { FamilyPage } from '../types';
import { DoneStatus, PersonName, PhoneText, ReadOnlyBadge } from './bits';
import { ClickableRow } from './ClickableRow';
import { ListPager, pageHref } from './ListPager';

/** Familles (design §3.2, AC-20): search by guardian name or phone, open a family. */
export function FamilyList({
  data,
  q,
  filters,
  canWrite,
  done,
  focusKey,
}: {
  data: FamilyPage | null;
  q?: string;
  filters: ReactNode;
  canWrite: boolean;
  done?: string | null;
  /** Set after an action whose result is announced: the `<h1>` takes focus (design §6). */
  focusKey?: string | null;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const empty = data !== null && data.page.totalElements === 0;
  return (
    <div className="flex flex-col gap-5" data-testid="families-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <PageTitle focusKey={focusKey} testId="families-title">
              {t('families.title')}
            </PageTitle>
            {!canWrite && <ReadOnlyBadge />}
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400">{t('families.subtitle')}</p>
        </div>
        {canWrite && (
          <Link href="/students/new" className={buttonVariants()} data-testid="families-new">
            <PlusIcon />
            {t('list.new')}
          </Link>
        )}
      </div>
      <DoneStatus message={done} />
      {empty && !q ? (
        <div
          data-testid="families-empty"
          className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-gray-300 p-8 text-center dark:border-gray-700"
        >
          <h2 className="font-semibold text-gray-800 dark:text-white/90">
            {t('families.emptyTitle')}
          </h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">{t('families.emptyBody')}</p>
        </div>
      ) : (
        <>
          {filters}
          <div aria-live="polite" className="flex flex-col gap-4">
            {data === null ? (
              <div
                role="alert"
                data-testid="families-error"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              >
                {t('families.loadError')}
                <Link
                  href={pageHref('/families', { q }, 0)}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  {t('common.retry')}
                </Link>
              </div>
            ) : empty ? (
              <div
                data-testid="families-no-result"
                className="flex flex-col items-center gap-2 rounded-2xl border border-gray-200 p-6 text-center dark:border-gray-800"
              >
                <p className="text-sm text-gray-700 dark:text-gray-300">
                  {t('families.noResult', { q: q ?? '' })}
                </p>
                <Link
                  href="/families"
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  {t('list.noResultClear')}
                </Link>
              </div>
            ) : (
              <>
                <Table data-testid="families-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('families.colFamily')}</TableHead>
                      <TableHead className="hidden sm:table-cell">
                        {t('families.colPrimary')}
                      </TableHead>
                      <TableHead className="hidden md:table-cell">
                        {t('families.colPhone')}
                      </TableHead>
                      <TableHead>{t('families.colChildren')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.content.map((f) => (
                      <ClickableRow key={f.id} href={`/families/${f.id}`} testId="family-row">
                        <TableCell className="align-top">
                          <Link
                            href={`/families/${f.id}`}
                            prefetch={false}
                            className="font-medium text-gray-800 hover:text-brand-600 dark:text-white/90"
                            data-testid="family-name"
                          >
                            {t('familyName', { name: familyLastName(f.primaryGuardian, locale) })}
                          </Link>
                          <span className="mt-1 block text-xs text-gray-500 md:hidden">
                            <PhoneText phone={f.primaryGuardian.phone} />
                          </span>
                        </TableCell>
                        <TableCell className="hidden align-top sm:table-cell">
                          <PersonName names={f.primaryGuardian} withOther context="table" />
                          <span className="block meta-line">
                            {t(`rel.${f.primaryGuardian.relationship}`)}
                          </span>
                        </TableCell>
                        <TableCell className="hidden align-top md:table-cell">
                          <PhoneText phone={f.primaryGuardian.phone} />
                        </TableCell>
                        <TableCell className="align-top tabular-nums" data-testid="family-children">
                          {f.activeStudentCount}
                        </TableCell>
                      </ClickableRow>
                    ))}
                  </TableBody>
                </Table>
                <ListPager page={data.page} hrefFor={(n) => pageHref('/families', { q }, n)} />
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
