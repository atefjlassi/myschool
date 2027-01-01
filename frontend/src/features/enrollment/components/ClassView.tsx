import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { type Fact, Facts } from '@/components/Facts';
import { NavTabs } from '@/components/NavTabs';
import { Notice } from '@/components/Notice';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { PageTitle } from '@/components/PageTitle';
import { RecordHeader } from '@/components/RecordHeader';
import { SearchInput } from '@/components/SearchInput';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { label } from '@/features/setup/catalog-label';
import { CallLink, MatriculeText, PersonName } from '@/features/students/components/bits';
import { ClickableRow } from '@/features/students/components/ClickableRow';
import { ListPager, pageHref } from '@/features/students/components/ListPager';
import { ListPanel } from '@/features/students/components/ListTabs';
import type { StudentPage } from '@/features/students/types';
import { Link } from '@/i18n/navigation';
import { placesOf } from '../places';
import type { ClassOverviewClass, EnrollmentLevel } from '../types';
import { ClassName } from './bits';
import { LevelDisc } from './LevelDisc';
import { RowChangeClass, type RowChangeClassProps } from './RowChangeClass';

/**
 * One class (F-103 AC-15): its numbers, a search among its students, and for writers "Ajouter des
 * élèves" and "Changer de classe". Presentational: the page loads.
 */
export function ClassView({
  schoolClass,
  level,
  establishment,
  yearLabel,
  backHref,
  href,
  q,
  data,
  tab = 'students',
  subjects,
  subjectCount,
  add,
  change,
}: {
  schoolClass: ClassOverviewClass;
  level: EnrollmentLevel;
  establishment: string;
  yearLabel: string;
  backHref: string;
  /** This page's path, without the locale. */
  href: string;
  q?: string;
  /** `null`: the list failed to load. */
  data: StudentPage | null;
  tab?: 'students' | 'subjects';
  /** Who teaches what (F-201 AC-19), in place of the list of students. */
  subjects?: ReactNode;
  /** Not known when they could not be loaded. */
  subjectCount?: number;
  add?: ReactNode;
  /** Writers only, in a year that is not over. */
  change: Omit<RowChangeClassProps, 'student'> | null;
}) {
  const t = useTranslations('enrollment');
  const tSubjects = useTranslations('subjects');
  const locale = useLocale();
  const places = placesOf(schoolClass);
  const figure = (key: string, label: string, value: number): Fact => ({
    key,
    label,
    value: (
      <span className="tabular-nums" data-testid={`class-${key}`}>
        {value}
      </span>
    ),
  });
  const facts: Fact[] = [
    { key: 'level', label: t('class.level'), value: label(level, locale), plain: true },
    figure('students', t('classes.students'), schoolClass.studentCount),
    ...(places.kind === 'unlimited'
      ? []
      : [
          figure(
            'places',
            places.kind === 'over' ? t('class.over') : t('class.free'),
            places.kind === 'free' || places.kind === 'over' ? places.n : 0,
          ),
        ]),
    figure('girls', t('class.girls'), schoolClass.girlCount),
    figure('boys', t('class.boys'), schoolClass.boyCount),
    { key: 'establishment', label: t('class.establishment'), value: establishment, plain: true },
    {
      key: 'year',
      label: t('class.year'),
      value: <bdi dir="ltr">{yearLabel}</bdi>,
      plain: true,
    },
  ];
  return (
    <div className="flex flex-col gap-6" data-testid="class-page">
      <RecordHeader
        breadcrumb={
          <PageBreadcrumb
            parents={[{ href: backHref, label: t('classes.title') }]}
            current={<ClassName name={schoolClass.name} />}
          />
        }
        mark={
          <LevelDisc level={level.shortCode} large>
            {level.shortCode}
          </LevelDisc>
        }
        title={
          <PageTitle testId="class-title">
            <ClassName name={schoolClass.name} />
          </PageTitle>
        }
        facts={<Facts testId="class-figures" facts={facts} />}
        actions={tab === 'students' && add}
      />
      <NavTabs
        label={tSubjects('ofClass.tabs')}
        scroll={false}
        tabs={[
          {
            href,
            label: tSubjects('ofClass.students'),
            testId: 'class-tab-students',
            current: tab === 'students',
            count: schoolClass.studentCount,
          },
          {
            href: `${href}?tab=subjects`,
            label: tSubjects('ofClass.tab'),
            testId: 'class-tab-subjects',
            current: tab === 'subjects',
            count: subjectCount,
          },
        ]}
      />
      {tab === 'subjects' ? (
        subjects
      ) : (
        <ListPanel testId="class-list">
          {/* A plain GET form: works before hydration. */}
          <form role="search" action={`/${locale}${href}`} method="get" className="flex gap-2">
            <SearchInput
              name="q"
              maxLength={100}
              defaultValue={q}
              aria-label={t('class.search')}
              placeholder={t('class.search')}
              data-testid="class-search"
            />
            <Button type="submit" variant="outline" data-testid="class-search-submit">
              {t('class.searchSubmit')}
            </Button>
          </form>
          <div className="flex flex-col gap-4">
            {!data ? (
              <Notice tone="destructive" role="alert" testId="class-error">
                {t('loadError')}
              </Notice>
            ) : data.content.length === 0 ? (
              <EmptyState testId="class-empty" title={q ? t('add.noMatch') : t('class.empty')} />
            ) : (
              <>
                <Table data-testid="class-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('class.student')}</TableHead>
                      <TableHead className="hidden md:table-cell">{t('class.age')}</TableHead>
                      <TableHead className="hidden lg:table-cell">{t('class.gender')}</TableHead>
                      <TableHead className="hidden sm:table-cell">{t('class.matricule')}</TableHead>
                      <TableHead className="hidden md:table-cell">{t('class.guardian')}</TableHead>
                      <TableHead className="hidden md:table-cell">{t('class.phone')}</TableHead>
                      {change && (
                        <TableHead>
                          <span className="sr-only">{t('change.title')}</span>
                        </TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.content.map((s) => {
                      const age = typeof s.age === 'number' ? t('age', { n: s.age }) : '—';
                      const gender = s.gender ? t(`gender.${s.gender}`) : '—';
                      return (
                        <ClickableRow key={s.id} href={`/students/${s.id}`} testId="class-student">
                          <TableCell>
                            <Link
                              href={`/students/${s.id}`}
                              prefetch={false}
                              className="text-base font-medium underline-offset-4 hover:underline"
                            >
                              <PersonName names={s} withOther context="table" />
                            </Link>
                            <span className="mt-1 block text-muted-foreground md:hidden">
                              {age} · {gender}
                            </span>
                          </TableCell>
                          <TableCell className="hidden whitespace-nowrap md:table-cell">
                            {age}
                          </TableCell>
                          <TableCell className="hidden lg:table-cell">{gender}</TableCell>
                          <TableCell className="hidden sm:table-cell">
                            <MatriculeText value={s.matricule} />
                          </TableCell>
                          <TableCell className="hidden md:table-cell">
                            {s.primaryGuardian && (
                              <span className="block">
                                <PersonName
                                  names={s.primaryGuardian}
                                  order="natural"
                                  context="table"
                                />
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="hidden w-px md:table-cell">
                            <CallLink phone={s.primaryGuardianPhone} />
                          </TableCell>
                          {change && (
                            <TableCell className="text-end">
                              <RowChangeClass {...change} student={s} />
                            </TableCell>
                          )}
                        </ClickableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                <ListPager page={data.page} hrefFor={(n) => pageHref(href, { q }, n)} />
              </>
            )}
          </div>
        </ListPanel>
      )}
    </div>
  );
}
