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
import { ClassName } from '@/features/enrollment/components/bits';
import { Link } from '@/i18n/navigation';
import { FAMILY_TABS, type FamilyListParams, familyUrlParams } from '../list-params';
import { familyLastName, scriptAttrs } from '../names';
import type { FamilyListItem, FamilyPage } from '../types';
import { CallLink, DoneStatus, GapBadges, PersonName, ReadOnlyBadge } from './bits';
import { ClickableRow } from './ClickableRow';
import { ListPager, pageHref } from './ListPager';
import { ListCard, ListTabs } from './ListTabs';

const COUNT_OF = {
  WITH_ACTIVE_STUDENTS: 'withActiveStudents',
  INCOMPLETE: 'incomplete',
  WITHOUT_ACTIVE_STUDENT: 'withoutActiveStudent',
} as const;

/**
 * Familles (docs/design/ui-redesign, AC-20…AC-20b): tabs with totals, search by guardian or child,
 * each row names the active children and calls the primary guardian.
 */
export function FamilyList({
  data,
  params,
  filters,
  canWrite,
  awaitingSetup = false,
  done,
  focusKey,
}: {
  /** `null`: the list could not be loaded. */
  data: FamilyPage | null;
  params: FamilyListParams;
  filters: ReactNode;
  canWrite: boolean;
  /** No establishment yet: not a read-only account. */
  awaitingSetup?: boolean;
  done?: string | null;
  /** Set after an action whose result is announced: the `<h1>` takes focus (design §6). */
  focusKey?: string | null;
}) {
  const t = useTranslations('students');
  const urlParams = familyUrlParams(params);
  const counts = data?.counts;
  const filtered = Boolean(params.q || params.establishment);
  const firstUse =
    !!counts && !filtered && counts.withActiveStudents + counts.withoutActiveStudent === 0;
  return (
    <div className="flex flex-col gap-5" data-testid="families-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <PageTitle focusKey={focusKey} testId="families-title">
              {t('families.title')}
            </PageTitle>
            {!canWrite && !awaitingSetup && <ReadOnlyBadge />}
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400">{t('families.subtitle')}</p>
        </div>
        {canWrite && (
          <Link
            href="/students/new"
            className={buttonVariants({ className: 'h-11 w-full sm:w-auto' })}
            data-testid="families-new"
          >
            <PlusIcon />
            {t('list.new')}
          </Link>
        )}
      </div>
      <DoneStatus message={done} />
      {firstUse ? (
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
        <ListCard testId="families-card">
          <ListTabs
            label={t('families.tabsLabel')}
            current={params.tab}
            tabs={FAMILY_TABS.map((tab) => ({
              key: tab,
              label: t(`families.tab.${tab}`),
              count: counts?.[COUNT_OF[tab]],
              href: pageHref('/families', familyUrlParams({ ...params, tab }), 0),
              attention: tab === 'INCOMPLETE',
            }))}
          />
          {filters}
          {data === null ? (
            <div
              role="alert"
              data-testid="families-error"
              className="mx-4 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 sm:mx-5 sm:mb-5 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400"
            >
              {t('families.loadError')}
              <Link
                href={pageHref('/families', urlParams, params.page)}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                {t('common.retry')}
              </Link>
            </div>
          ) : (
            <div aria-live="polite" className="border-t border-gray-200 dark:border-gray-800">
              {data.content.length === 0 ? (
                <div
                  data-testid="families-no-result"
                  className="flex flex-col items-center gap-3 p-8 text-center"
                >
                  <p className="text-sm text-gray-700 dark:text-gray-300">
                    {params.q
                      ? t('families.noResult', { q: params.q })
                      : params.establishment
                        ? t('families.noResultFiltered')
                        : t(`families.tabEmpty.${params.tab}`)}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {params.q && (
                      <Link
                        href={pageHref('/families', { ...urlParams, q: undefined }, 0)}
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                        data-testid="clear-search"
                      >
                        {t('list.noResultClear')}
                      </Link>
                    )}
                    {params.tab === 'WITH_ACTIVE_STUDENTS' &&
                      data.counts.withoutActiveStudent > 0 && (
                        <Link
                          href={pageHref(
                            '/families',
                            { ...urlParams, filter: 'WITHOUT_ACTIVE_STUDENT' },
                            0,
                          )}
                          className={buttonVariants({ variant: 'outline', size: 'sm' })}
                          data-testid="search-inactive"
                        >
                          {t('families.searchInactive')}
                        </Link>
                      )}
                  </div>
                </div>
              ) : (
                <>
                  <Table data-testid="families-table">
                    <TableHeader className="bg-gray-50 dark:bg-white/3">
                      <TableRow>
                        <TableHead>{t('families.colFamily')}</TableHead>
                        <TableHead className="hidden lg:table-cell">
                          {t('families.colPrimary')}
                        </TableHead>
                        <TableHead className="hidden md:table-cell">
                          {t('families.colPhone')}
                        </TableHead>
                        <TableHead className="hidden sm:table-cell">
                          {t('families.colChildren')}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.content.map((f) => (
                        <FamilyRow key={f.id} family={f} />
                      ))}
                    </TableBody>
                  </Table>
                  <div className="border-t border-gray-200 px-4 py-3 sm:px-5 dark:border-gray-800">
                    <ListPager
                      page={data.page}
                      hrefFor={(n) => pageHref('/families', urlParams, n)}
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

function FamilyRow({ family }: { family: FamilyListItem }) {
  const t = useTranslations('students');
  const locale = useLocale();
  const guardian = family.primaryGuardian;
  const otherScript = locale === 'ar' ? 'fr' : 'ar';
  const otherLastName = otherScript === 'ar' ? guardian.lastNameAr : guardian.lastNameFr;
  const mainMissing = locale === 'ar' ? !guardian.lastNameAr : !guardian.lastNameFr;
  return (
    <ClickableRow href={`/families/${family.id}`} testId="family-row">
      <TableCell className="align-top">
        <Link
          href={`/families/${family.id}`}
          prefetch={false}
          className="font-medium text-gray-800 hover:text-brand-600 dark:text-white/90"
          data-testid="family-name"
        >
          {t('familyName', { name: familyLastName(guardian, locale) })}
        </Link>
        {otherLastName && !mainMissing && (
          <span lang={otherScript} className="block text-start meta-line">
            <bdi {...scriptAttrs(otherScript)}>
              {t(`familyNameIn.${otherScript}`, { name: otherLastName })}
            </bdi>
          </span>
        )}
        <GapBadges gaps={family.guardianGaps} />
        <div className="mt-2 flex flex-col items-start gap-2 md:hidden">
          <span className="sm:hidden">
            <FamilyChildren family={family} />
          </span>
          <CallLink phone={guardian.phone} />
        </div>
      </TableCell>
      <TableCell className="hidden align-top lg:table-cell">
        <PersonName names={guardian} order="natural" context="table" />
        <span className="block meta-line">{t(`rel.${guardian.relationship}`)}</span>
      </TableCell>
      <TableCell className="hidden align-top md:table-cell">
        <CallLink phone={guardian.phone} />
      </TableCell>
      <TableCell className="hidden align-top sm:table-cell" data-testid="family-children">
        <FamilyChildren family={family} />
      </TableCell>
    </ClickableRow>
  );
}

/** Active children in the caller's scope, by first name; the others are only counted (AC-28). */
function FamilyChildren({ family }: { family: FamilyListItem }) {
  const t = useTranslations('students');
  const locale = useLocale();
  const elsewhere = family.activeStudentCount - family.activeStudents.length;
  if (family.activeStudentCount === 0) return <>{t('common.none')}</>;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {family.activeStudents.map((child) => {
        const inArabic = locale === 'ar' ? !!child.firstNameAr : !child.firstNameFr;
        return (
          <Link
            key={child.id}
            href={`/students/${child.id}`}
            prefetch={false}
            data-testid="family-child"
            className="inline-flex min-h-8 items-center rounded-lg bg-gray-100 px-2.5 text-gray-800 outline-none hover:bg-gray-200 focus-visible:shadow-focus-ring dark:bg-white/10 dark:text-white/90"
          >
            <bdi {...scriptAttrs(inArabic ? 'ar' : 'fr')}>
              {inArabic ? child.firstNameAr : child.firstNameFr}
            </bdi>
            {child.currentEnrollment?.schoolClass && (
              <span className="ms-1.5 text-gray-600 dark:text-gray-400">
                <ClassName name={child.currentEnrollment.schoolClass.name} />
              </span>
            )}
          </Link>
        );
      })}
      {elsewhere > 0 && (
        <span className="meta-line" data-testid="family-elsewhere">
          {t('families.elsewhere', { count: elsewhere })}
        </span>
      )}
    </span>
  );
}
