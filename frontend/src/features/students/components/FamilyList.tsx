import { PlusIcon, SearchXIcon, UsersIcon } from 'lucide-react';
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
import { ClassChip } from '@/features/enrollment/components/bits';
import { Link } from '@/i18n/navigation';
import { FAMILY_TABS, type FamilyListParams, familyUrlParams } from '../list-params';
import { familyLastName, scriptAttrs } from '../names';
import type { FamilyListItem, FamilyPage } from '../types';
import { CallLink, DoneStatus, GapBadges, PersonName, ReadOnlyBadge } from './bits';
import { ClickableRow } from './ClickableRow';
import { ListPager, pageHref } from './ListPager';
import { ListCard, ListTabs } from './ListTabs';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { PageHeader } from '@/components/PageHeader';
import { Notice } from '@/components/Notice';
import { EmptyState } from '@/components/EmptyState';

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
  const clearSearch = params.q && (
    <Link
      href={pageHref('/families', { ...urlParams, q: undefined }, 0)}
      className={buttonVariants({ variant: 'outline', size: 'sm' })}
      data-testid="clear-search"
    >
      {t('list.noResultClear')}
    </Link>
  );
  const searchInactive = params.tab === 'WITH_ACTIVE_STUDENTS' &&
    (counts?.withoutActiveStudent ?? 0) > 0 && (
      <Link
        href={pageHref('/families', { ...urlParams, filter: 'WITHOUT_ACTIVE_STUDENT' }, 0)}
        className={buttonVariants({ variant: 'outline', size: 'sm' })}
        data-testid="search-inactive"
      >
        {t('families.searchInactive')}
      </Link>
    );
  return (
    <div className="flex flex-col gap-6" data-testid="families-page">
      <PageBreadcrumb
        parents={[{ href: '/students', label: t('list.title') }]}
        current={t('families.title')}
      />
      <PageHeader>
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <PageTitle focusKey={focusKey} testId="families-title">
              {t('families.title')}
            </PageTitle>
            {!canWrite && !awaitingSetup && <ReadOnlyBadge />}
          </div>
          <p className="text-sm text-muted-foreground">{t('families.subtitle')}</p>
        </div>
        {canWrite && (
          <Link
            href="/students/new"
            className={buttonVariants({ className: 'w-full sm:w-auto' })}
            data-testid="families-new"
          >
            <PlusIcon data-icon="inline-start" />
            {t('list.new')}
          </Link>
        )}
      </PageHeader>
      <DoneStatus message={done} />
      {firstUse ? (
        <EmptyState
          testId="families-empty"
          className="border"
          icon={UsersIcon}
          title={<h2>{t('families.emptyTitle')}</h2>}
          description={t('families.emptyBody')}
        />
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
            <div className="p-4 pt-0">
              <Notice
                tone="destructive"
                role="alert"
                testId="families-error"
                action={
                  <Link
                    href={pageHref('/families', urlParams, params.page)}
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    {t('common.retry')}
                  </Link>
                }
              >
                {t('families.loadError')}
              </Notice>
            </div>
          ) : (
            <div aria-live="polite" className="border-t">
              {data.content.length === 0 ? (
                <EmptyState
                  testId="families-no-result"
                  icon={SearchXIcon}
                  title={
                    params.q
                      ? t('families.noResult', { q: params.q })
                      : params.establishment
                        ? t('families.noResultFiltered')
                        : t(`families.tabEmpty.${params.tab}`)
                  }
                  action={
                    (clearSearch || searchInactive) && (
                      <div className="flex flex-wrap justify-center gap-2">
                        {clearSearch}
                        {searchInactive}
                      </div>
                    )
                  }
                />
              ) : (
                <>
                  <Table data-testid="families-table">
                    <TableHeader>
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
                  <div className="border-t px-4 py-3">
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
      <TableCell>
        <Link
          href={`/families/${family.id}`}
          prefetch={false}
          className="font-medium underline-offset-4 hover:underline"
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
      <TableCell className="hidden lg:table-cell">
        <PersonName names={guardian} order="natural" context="table" />
        <span className="block meta-line">{t(`rel.${guardian.relationship}`)}</span>
      </TableCell>
      <TableCell className="hidden md:table-cell">
        <CallLink phone={guardian.phone} />
      </TableCell>
      <TableCell className="hidden sm:table-cell" data-testid="family-children">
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
            className={buttonVariants({ variant: 'secondary', size: 'sm' })}
          >
            <bdi {...scriptAttrs(inArabic ? 'ar' : 'fr')}>
              {inArabic ? child.firstNameAr : child.firstNameFr}
            </bdi>
            {child.currentEnrollment?.schoolClass && (
              <ClassChip
                level={child.currentEnrollment.level}
                name={child.currentEnrollment.schoolClass.name}
              />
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
