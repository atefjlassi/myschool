import {
  ChevronRightIcon,
  CircleCheckIcon,
  FileSpreadsheetIcon,
  PlusIcon,
  SearchXIcon,
  TriangleAlertIcon,
  UsersIcon,
} from 'lucide-react';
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
import { PageTitle } from '@/components/PageTitle';
import { EnrollmentText } from '@/features/enrollment/components/bits';
import { LevelDisc } from '@/features/enrollment/components/LevelDisc';
import { Badge } from '@/components/ui/badge';
import { Link } from '@/i18n/navigation';
import { STUDENT_TABS, type StudentListParams, studentUrlParams } from '../list-params';
import { establishmentName, familyLastName, initials } from '../names';
import type { StudentListItem, StudentPage } from '../types';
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
import { PageHeader } from '@/components/PageHeader';
import { Notice } from '@/components/Notice';
import { EmptyState } from '@/components/EmptyState';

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
  incompleteFamilies = 0,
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
  /** Families "À compléter"; 0 when there is none, or when it could not be read. */
  incompleteFamilies?: number;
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

  const clearSearch = params.q && (
    <Link
      href={pageHref('/students', { ...urlParams, q: undefined }, 0)}
      className={buttonVariants({ variant: 'outline', size: 'sm' })}
      data-testid="clear-search"
    >
      {t('list.noResultClear')}
    </Link>
  );
  const searchArchived = params.tab === 'ACTIVE' && (counts?.archived ?? 0) > 0 && (
    <Link
      href={pageHref('/students', { ...urlParams, status: 'ALL' }, 0)}
      className={buttonVariants({ variant: 'outline', size: 'sm' })}
      data-testid="search-archived"
    >
      {t('list.noResultSearchAll')}
    </Link>
  );

  return (
    <div className="flex flex-col gap-6" data-testid="students-page">
      <PageHeader>
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle focusKey={focusKey} testId="students-title">
            {t('list.title')}
          </PageTitle>
          {!awaitingSetup && <FamiliesLink incomplete={incompleteFamilies} />}
          {!canWrite && !awaitingSetup && <ReadOnlyBadge />}
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">
            <Link
              href="/students/import"
              className={buttonVariants({ variant: 'outline' })}
              data-testid="students-import"
            >
              <FileSpreadsheetIcon data-icon="inline-start" />
              {t('list.import')}
            </Link>
            <Link href="/students/new" className={buttonVariants()} data-testid="students-new">
              <PlusIcon data-icon="inline-start" />
              {t('list.new')}
            </Link>
          </div>
        )}
      </PageHeader>
      <DoneStatus message={done} />
      {isOwner && plan?.exceeded && (
        <Notice tone="warning" role="status" testId="plan-limit">
          {t('list.planLimit', { count: plan.activeStudents, max: plan.maxStudents })}
        </Notice>
      )}

      {state.kind === 'firstUse' ? (
        <EmptyState
          testId="students-empty"
          className="border"
          icon={UsersIcon}
          title={<h2>{t('list.emptyTitle')}</h2>}
          description={
            canWrite
              ? t('list.emptyBody')
              : awaitingSetup
                ? t('list.emptySetup')
                : t('list.emptyReadOnly')
          }
          action={
            canWrite && (
              <>
                <div className="flex flex-wrap justify-center gap-2">
                  <Link href="/students/new" className={buttonVariants()}>
                    <PlusIcon data-icon="inline-start" />
                    {t('list.new')}
                  </Link>
                  <Link
                    href="/students/import"
                    className={buttonVariants({ variant: 'outline' })}
                    data-testid="students-empty-import"
                  >
                    <FileSpreadsheetIcon data-icon="inline-start" />
                    {t('list.import')}
                  </Link>
                </div>
                {isOwner && (
                  <p className="text-muted-foreground">
                    {t('list.emptyMatricules')}{' '}
                    <Link href="/settings/matricules" className="text-link">
                      {t('list.emptyMatriculesLink')}
                    </Link>
                  </p>
                )}
              </>
            )
          }
        />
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
            <div className="p-4 pt-0">
              <Notice
                tone="destructive"
                role="alert"
                testId="students-error"
                action={
                  <Link
                    href={pageHref('/students', urlParams, params.page)}
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    {t('common.retry')}
                  </Link>
                }
              >
                {t('list.loadError')}
              </Notice>
            </div>
          ) : (
            <div aria-live="polite" className="border-t">
              {params.tab === 'ARCHIVED' && state.data.content.length > 0 && (
                <div className="p-4">
                  <InfoNote testId="archived-info">{t('list.archivedInfo')}</InfoNote>
                </div>
              )}
              {state.data.content.length === 0 ? (
                <EmptyState
                  testId="students-no-result"
                  icon={
                    params.tab === 'INCOMPLETE' && !params.q && !filtered
                      ? CircleCheckIcon
                      : SearchXIcon
                  }
                  title={
                    <h2>
                      {params.tab === 'INCOMPLETE' && !params.q && !filtered
                        ? t('list.allCompleteTitle')
                        : t('list.noResultTitle')}
                    </h2>
                  }
                  description={
                    params.q
                      ? t('list.noResultBody', { q: params.q })
                      : params.tab === 'INCOMPLETE' && !filtered
                        ? t('list.allCompleteBody')
                        : t('list.noResultFiltered')
                  }
                  action={
                    (clearSearch || searchArchived) && (
                      <div className="flex flex-wrap justify-center gap-2">
                        {clearSearch}
                        {searchArchived}
                      </div>
                    )
                  }
                />
              ) : (
                <>
                  <Table data-testid="students-table">
                    <TableHeader>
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
                        <TableHead className="hidden lg:table-cell">
                          {t('families.colFamily')}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {state.data.content.map((s) => {
                        const age =
                          typeof s.age === 'number' ? t('detail.ageYears', { n: s.age }) : null;
                        return (
                          <ClickableRow key={s.id} href={`/students/${s.id}`} testId="student-row">
                            <TableCell>
                              <div className="flex gap-3">
                                <LevelDisc level={s.currentEnrollment?.level.shortCode}>
                                  {initials(s, locale)}
                                </LevelDisc>
                                <div className="min-w-0 flex-1 self-center">
                                  <div className="flex flex-wrap items-start gap-2">
                                    <Link
                                      href={`/students/${s.id}`}
                                      prefetch={false}
                                      className="font-medium underline-offset-4 hover:underline"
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
                                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground md:hidden">
                                    <span className="sm:hidden">
                                      <MatriculeText value={s.matricule} />
                                    </span>
                                    <EnrollmentText enrollment={s.currentEnrollment} quiet />
                                    {age && <span>{age}</span>}
                                    <PhoneText phone={s.primaryGuardianPhone} link />
                                    <FamilyLink student={s} />
                                  </div>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="hidden md:table-cell" data-testid="student-class">
                              {s.status === 'ARCHIVED' && !s.currentEnrollment ? (
                                t('common.none')
                              ) : (
                                <EnrollmentText enrollment={s.currentEnrollment} />
                              )}
                            </TableCell>
                            <TableCell
                              className="hidden whitespace-nowrap md:table-cell"
                              data-testid="student-age"
                            >
                              {age ?? t('common.none')}
                            </TableCell>
                            <TableCell className="hidden sm:table-cell">
                              <MatriculeText value={s.matricule} testId="student-matricule" />
                            </TableCell>
                            {showEstablishment && (
                              <TableCell className="hidden lg:table-cell xl:whitespace-nowrap">
                                {establishmentName(s.establishment, locale)}
                              </TableCell>
                            )}
                            <TableCell
                              className="hidden md:table-cell xl:whitespace-nowrap"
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
                              <span className="block lg:hidden">
                                <FamilyLink student={s} />
                              </span>
                            </TableCell>
                            <TableCell
                              className="hidden lg:table-cell"
                              data-testid="student-family"
                            >
                              <FamilyLink student={s} />
                            </TableCell>
                          </ClickableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  <div className="border-t px-4 py-3">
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

/** Familles, next to the title: the list is not in the menu (IMP-007). */
function FamiliesLink({ incomplete }: { incomplete: number }) {
  const t = useTranslations('students');
  return (
    <Link
      href="/families"
      className={buttonVariants({ variant: 'outline' })}
      data-testid="students-families"
    >
      <UsersIcon data-icon="inline-start" />
      {t('families.title')}
      {incomplete > 0 && (
        <Badge variant="warning" data-testid="families-incomplete">
          <TriangleAlertIcon />
          {t('families.incomplete', { count: incomplete })}
        </Badge>
      )}
      <ChevronRightIcon data-icon="inline-end" className="rtl:rotate-180" />
    </Link>
  );
}

function FamilyLink({ student }: { student: StudentListItem }) {
  const t = useTranslations('students');
  const name = familyLastName(student.primaryGuardian, useLocale());
  return (
    <Link
      href={`/families/${student.familyId}`}
      prefetch={false}
      className="inline-flex items-center text-link max-md:min-h-11"
    >
      {name ? t('familyName', { name }) : t('families.open')}
    </Link>
  );
}
