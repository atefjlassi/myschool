import { PlusIcon, UsersIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { WarningCallout } from '@/components/WarningCallout';
import { PageTitle } from '@/components/PageTitle';
import { Link } from '@/i18n/navigation';
import type { StudentListParams } from '../data';
import { establishmentName } from '../names';
import type { StudentPage } from '../types';
import {
  DoneStatus,
  IncompleteBadge,
  InfoNote,
  MatriculeText,
  PersonName,
  PhoneText,
  ReadOnlyBadge,
  StatusBadge,
} from './bits';
import { ClickableRow } from './ClickableRow';
import { ListPager, pageHref } from './ListPager';

export type StudentListState =
  { kind: 'filled'; data: StudentPage } | { kind: 'firstUse' } | { kind: 'error' };

/**
 * Student list (design §3.1): title, plan-limit notice (OWNER), filters, table, pager, and the
 * first-use / no-result / archived / error / read-only states. Presentational: the page loads.
 */
export function StudentList({
  state,
  params,
  filters,
  showEstablishment,
  canWrite,
  isOwner,
  done,
  focusKey,
}: {
  state: StudentListState;
  params: StudentListParams;
  filters: React.ReactNode;
  showEstablishment: boolean;
  canWrite: boolean;
  isOwner: boolean;
  done?: string | null;
  /** Set after an action whose result is announced: the `<h1>` takes focus (design §6). */
  focusKey?: string | null;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const listParams = {
    q: params.q,
    status: params.status === 'ACTIVE' ? undefined : params.status,
    establishment: params.establishment,
  };
  const plan = state.kind === 'filled' ? state.data.planUsage : null;

  return (
    <div className="flex flex-col gap-5" data-testid="students-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle focusKey={focusKey} testId="students-title">
            {t('list.title')}
          </PageTitle>
          {!canWrite && <ReadOnlyBadge />}
        </div>
        {canWrite && (
          <Link href="/students/new" className={buttonVariants()} data-testid="students-new">
            <PlusIcon />
            {t('list.new')}
          </Link>
        )}
      </div>
      <DoneStatus message={done} />
      {isOwner && plan?.exceeded && (
        <div role="status" data-testid="plan-limit">
          <WarningCallout>
            {t('list.planLimit', { count: plan.activeStudents, max: plan.maxStudents })}
          </WarningCallout>
        </div>
      )}

      {state.kind === 'firstUse' ? (
        <div
          data-testid="students-empty"
          className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-gray-300 p-8 text-center dark:border-gray-700"
        >
          <UsersIcon aria-hidden className="size-8 text-gray-400" />
          <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
            {t('list.emptyTitle')}
          </h2>
          {canWrite ? (
            <>
              <p className="max-w-md text-sm text-gray-600 dark:text-gray-400">
                {t('list.emptyBody')}
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <Link href="/students/new" className={buttonVariants()}>
                  <PlusIcon />
                  {t('list.new')}
                </Link>
                <span
                  aria-disabled="true"
                  data-testid="students-import"
                  className={buttonVariants({
                    variant: 'outline',
                    className: 'pointer-events-none opacity-60',
                  })}
                >
                  {t('list.emptyImport')}
                  <Badge color="light" size="sm">
                    {t('list.soon')}
                  </Badge>
                </span>
              </div>
              {isOwner && (
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {t('list.emptyMatricules')}{' '}
                  <Link href="/settings/matricules" className="text-brand-600 hover:underline">
                    {t('list.emptyMatriculesLink')}
                  </Link>
                </p>
              )}
            </>
          ) : (
            <p className="max-w-md text-sm text-gray-600 dark:text-gray-400">
              {t('list.emptyReadOnly')}
            </p>
          )}
        </div>
      ) : (
        <>
          {filters}
          {state.kind === 'error' ? (
            <div
              role="alert"
              data-testid="students-error"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400"
            >
              {t('list.loadError')}
              <Link
                href={pageHref('/students', listParams, params.page)}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                {t('common.retry')}
              </Link>
            </div>
          ) : (
            <div aria-live="polite" className="flex flex-col gap-4">
              {params.status === 'ARCHIVED' && (
                <InfoNote testId="archived-info">{t('list.archivedInfo')}</InfoNote>
              )}
              {state.data.content.length === 0 ? (
                <div
                  data-testid="students-no-result"
                  className="flex flex-col items-center gap-2 rounded-2xl border border-gray-200 p-6 text-center dark:border-gray-800"
                >
                  <h2 className="font-semibold text-gray-800 dark:text-white/90">
                    {t('list.noResultTitle')}
                  </h2>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {params.q
                      ? t('list.noResultBody', { q: params.q })
                      : t('list.noResultFiltered')}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {params.q && (
                      <Link
                        href={pageHref('/students', { ...listParams, q: undefined }, 0)}
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                        data-testid="clear-search"
                      >
                        {t('list.noResultClear')}
                      </Link>
                    )}
                    {params.status === 'ACTIVE' && (
                      <Link
                        href={pageHref('/students', { ...listParams, status: 'ALL' }, 0)}
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                        data-testid="search-archived"
                      >
                        {t('list.noResultSearchAll')}
                      </Link>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <Table data-testid="students-table">
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('list.colMatricule')}</TableHead>
                        <TableHead>{t('list.colName')}</TableHead>
                        {showEstablishment && (
                          <TableHead className="hidden md:table-cell">
                            {t('list.colEstablishment')}
                          </TableHead>
                        )}
                        <TableHead className="hidden md:table-cell">
                          {t('list.colGuardianPhone')}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {state.data.content.map((s) => (
                        <ClickableRow key={s.id} href={`/students/${s.id}`} testId="student-row">
                          <TableCell className="align-top">
                            <MatriculeText value={s.matricule} testId="student-matricule" />
                          </TableCell>
                          <TableCell className="align-top">
                            <div className="flex flex-wrap items-start gap-2">
                              <Link
                                href={`/students/${s.id}`}
                                prefetch={false}
                                className="font-medium text-gray-800 hover:text-brand-600 dark:text-white/90"
                              >
                                <PersonName
                                  names={s}
                                  withOther
                                  context="table"
                                  testId="student-name"
                                />
                              </Link>
                              {params.status !== 'ACTIVE' && s.status === 'ARCHIVED' && (
                                <StatusBadge status="ARCHIVED" />
                              )}
                              {s.documentGaps.length > 0 && <IncompleteBadge />}
                            </div>
                            <span className="mt-1 block text-xs text-gray-500 md:hidden">
                              <PhoneText phone={s.primaryGuardianPhone} />
                            </span>
                          </TableCell>
                          {showEstablishment && (
                            <TableCell className="hidden align-top md:table-cell">
                              {establishmentName(s.establishment, locale)}
                            </TableCell>
                          )}
                          <TableCell className="hidden align-top md:table-cell">
                            <PhoneText phone={s.primaryGuardianPhone} />
                          </TableCell>
                        </ClickableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <ListPager
                    page={state.data.page}
                    hrefFor={(n) => pageHref('/students', listParams, n)}
                  />
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
