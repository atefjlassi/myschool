import { FileSpreadsheetIcon, PlusIcon, UsersIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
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
import { EnrollmentText } from '@/features/enrollment/components/bits';
import { Link } from '@/i18n/navigation';
import { STUDENT_TABS, type StudentListParams, studentUrlParams } from '../list-params';
import { establishmentName } from '../names';
import type { StudentPage } from '../types';
import {
  DoneStatus,
  GapBadges,
  InfoNote,
  MatriculeText,
  PersonName,
  PhoneText,
  ReadOnlyBadge,
  StatusBadge,
} from './bits';
import { ClickableRow } from './ClickableRow';
import { ListPager, pageHref } from './ListPager';
import { ListCard, ListTabs } from './ListTabs';

export type StudentListState =
  { kind: 'filled'; data: StudentPage } | { kind: 'firstUse' } | { kind: 'error' };

const COUNT_OF = {
  ACTIVE: 'active',
  INCOMPLETE: 'incomplete',
  ARCHIVED: 'archived',
  ALL: 'all',
} as const;

/**
 * Student list (docs/design/ui-redesign, AC-19a…AC-19c): title, plan-limit notice (OWNER), one card
 * with the tabs and their totals, the search and filters, the rows and the pager; first-use,
 * no-result, archived, error and read-only states. Presentational: the page loads.
 */
export function StudentList({
  state,
  params,
  filters,
  showEstablishment,
  canWrite,
  awaitingSetup = false,
  isOwner,
  done,
  focusKey,
}: {
  state: StudentListState;
  params: StudentListParams;
  filters: React.ReactNode;
  showEstablishment: boolean;
  canWrite: boolean;
  /** No establishment yet: the user will register students once the school is set up. */
  awaitingSetup?: boolean;
  isOwner: boolean;
  done?: string | null;
  /** Set after an action whose result is announced: the `<h1>` takes focus (design §6). */
  focusKey?: string | null;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const urlParams = studentUrlParams(params);
  const plan = state.kind === 'filled' ? state.data.planUsage : null;
  const counts = state.kind === 'filled' ? state.data.counts : null;
  const filtered = Boolean(
    params.establishment || params.level || params.schoolClass || params.age || params.gender,
  );

  return (
    <div className="flex flex-col gap-5" data-testid="students-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle focusKey={focusKey} testId="students-title">
            {t('list.title')}
          </PageTitle>
          {!canWrite && !awaitingSetup && <ReadOnlyBadge />}
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2.5 max-sm:w-full max-sm:*:flex-1">
            <Link
              href="/students/import"
              className={buttonVariants({ variant: 'outline', className: 'h-11' })}
              data-testid="students-import"
            >
              <FileSpreadsheetIcon />
              {t('list.import')}
            </Link>
            <Link
              href="/students/new"
              className={buttonVariants({ className: 'h-11' })}
              data-testid="students-new"
            >
              <PlusIcon />
              {t('list.new')}
            </Link>
          </div>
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
                <Link
                  href="/students/import"
                  className={buttonVariants({ variant: 'outline' })}
                  data-testid="students-empty-import"
                >
                  <FileSpreadsheetIcon />
                  {t('list.import')}
                </Link>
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
              {awaitingSetup ? t('list.emptySetup') : t('list.emptyReadOnly')}
            </p>
          )}
        </div>
      ) : (
        <ListCard testId="students-card">
          <ListTabs
            label={t('list.tabsLabel')}
            current={params.tab}
            tabs={STUDENT_TABS.map((tab) => ({
              key: tab,
              label: t(`list.tab.${tab}`),
              count: counts?.[COUNT_OF[tab]],
              href: pageHref('/students', studentUrlParams({ ...params, tab }), 0),
              attention: tab === 'INCOMPLETE',
            }))}
          />
          {filters}
          {state.kind === 'error' ? (
            <div
              role="alert"
              data-testid="students-error"
              className="mx-4 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 sm:mx-5 sm:mb-5 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400"
            >
              {t('list.loadError')}
              <Link
                href={pageHref('/students', urlParams, params.page)}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                {t('common.retry')}
              </Link>
            </div>
          ) : (
            <div aria-live="polite" className="border-t border-gray-200 dark:border-gray-800">
              {params.tab === 'ARCHIVED' && state.data.content.length > 0 && (
                <div className="p-4 sm:px-5">
                  <InfoNote testId="archived-info">{t('list.archivedInfo')}</InfoNote>
                </div>
              )}
              {state.data.content.length === 0 ? (
                <div
                  data-testid="students-no-result"
                  className="flex flex-col items-center gap-2 p-8 text-center"
                >
                  <h2 className="font-semibold text-gray-800 dark:text-white/90">
                    {params.tab === 'INCOMPLETE' && !params.q && !filtered
                      ? t('list.allCompleteTitle')
                      : t('list.noResultTitle')}
                  </h2>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {params.q
                      ? t('list.noResultBody', { q: params.q })
                      : params.tab === 'INCOMPLETE' && !filtered
                        ? t('list.allCompleteBody')
                        : t('list.noResultFiltered')}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {params.q && (
                      <Link
                        href={pageHref('/students', { ...urlParams, q: undefined }, 0)}
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                        data-testid="clear-search"
                      >
                        {t('list.noResultClear')}
                      </Link>
                    )}
                    {params.tab === 'ACTIVE' && (counts?.archived ?? 0) > 0 && (
                      <Link
                        href={pageHref('/students', { ...urlParams, status: 'ALL' }, 0)}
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
                    <TableHeader className="bg-gray-50 dark:bg-white/3">
                      <TableRow>
                        <TableHead>{t('list.colName')}</TableHead>
                        <TableHead className="hidden md:table-cell">{t('list.colClass')}</TableHead>
                        <TableHead className="hidden md:table-cell">{t('list.colAge')}</TableHead>
                        <TableHead className="hidden sm:table-cell">
                          {t('list.colMatricule')}
                        </TableHead>
                        {showEstablishment && (
                          <TableHead className="hidden lg:table-cell">
                            {t('list.colEstablishment')}
                          </TableHead>
                        )}
                        <TableHead className="hidden md:table-cell">
                          {t('list.colGuardian')}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {state.data.content.map((s) => {
                        const age =
                          typeof s.age === 'number' ? t('detail.ageYears', { n: s.age }) : null;
                        return (
                          <ClickableRow key={s.id} href={`/students/${s.id}`} testId="student-row">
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
                                {params.tab === 'ALL' && s.status === 'ARCHIVED' && (
                                  <StatusBadge status="ARCHIVED" />
                                )}
                              </div>
                              <GapBadges gaps={s.documentGaps} />
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-gray-600 md:hidden dark:text-gray-400">
                                <span className="sm:hidden">
                                  <MatriculeText value={s.matricule} />
                                </span>
                                <EnrollmentText enrollment={s.currentEnrollment} quiet />
                                {age && <span>{age}</span>}
                                <PhoneText phone={s.primaryGuardianPhone} link />
                              </div>
                            </TableCell>
                            <TableCell
                              className="hidden align-top md:table-cell"
                              data-testid="student-class"
                            >
                              {s.status === 'ARCHIVED' && !s.currentEnrollment ? (
                                t('common.none')
                              ) : (
                                <EnrollmentText enrollment={s.currentEnrollment} />
                              )}
                            </TableCell>
                            <TableCell
                              className="hidden align-top whitespace-nowrap md:table-cell"
                              data-testid="student-age"
                            >
                              {age ?? t('common.none')}
                            </TableCell>
                            <TableCell className="hidden align-top sm:table-cell">
                              <MatriculeText value={s.matricule} testId="student-matricule" />
                            </TableCell>
                            {showEstablishment && (
                              <TableCell className="hidden align-top lg:table-cell">
                                {establishmentName(s.establishment, locale)}
                              </TableCell>
                            )}
                            <TableCell
                              className="hidden align-top md:table-cell"
                              data-testid="student-guardian"
                            >
                              {s.primaryGuardian && (
                                <span className="block">
                                  <PersonName
                                    names={s.primaryGuardian}
                                    order="natural"
                                    context="table"
                                  />
                                </span>
                              )}
                              <PhoneText phone={s.primaryGuardianPhone} link />
                            </TableCell>
                          </ClickableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  <div className="border-t border-gray-200 px-4 py-3 sm:px-5 dark:border-gray-800">
                    <ListPager
                      page={state.data.page}
                      hrefFor={(n) => pageHref('/students', urlParams, n)}
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </ListCard>
      )}
    </div>
  );
}
