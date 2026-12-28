import { SearchIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { Notice } from '@/components/Notice';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { PageHeader } from '@/components/PageHeader';
import { PageTitle } from '@/components/PageTitle';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { label } from '@/features/setup/catalog-label';
import { MatriculeText, PersonName, PhoneText } from '@/features/students/components/bits';
import { ClickableRow } from '@/features/students/components/ClickableRow';
import { ListPager, pageHref } from '@/features/students/components/ListPager';
import { ListCard } from '@/features/students/components/ListTabs';
import type { StudentPage } from '@/features/students/types';
import { Link } from '@/i18n/navigation';
import { placesOf } from '../places';
import type { ClassOverviewClass, EnrollmentLevel } from '../types';
import { ClassName } from './bits';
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
  add?: ReactNode;
  /** Writers only, in a year that is not over. */
  change: Omit<RowChangeClassProps, 'student'> | null;
}) {
  const t = useTranslations('enrollment');
  const locale = useLocale();
  const places = placesOf(schoolClass);
  const figures: Array<[string, number, string]> = [
    ['students', schoolClass.studentCount, t('classes.students')],
    ...(places.kind === 'unlimited'
      ? []
      : [
          [
            'places',
            places.kind === 'free' || places.kind === 'over' ? places.n : 0,
            places.kind === 'over' ? t('class.over') : t('class.free'),
          ] as [string, number, string],
        ]),
    ['girls', schoolClass.girlCount, t('class.girls')],
    ['boys', schoolClass.boyCount, t('class.boys')],
  ];
  return (
    <div className="flex flex-col gap-6" data-testid="class-page">
      <PageBreadcrumb
        parents={[{ href: backHref, label: t('classes.title') }]}
        current={<ClassName name={schoolClass.name} />}
      />
      <PageHeader>
        <div className="flex flex-col gap-1">
          <PageTitle testId="class-title">
            <ClassName name={schoolClass.name} />
          </PageTitle>
          <p className="text-sm text-muted-foreground">
            {label(level, locale)} · {establishment} · <bdi dir="ltr">{yearLabel}</bdi>
          </p>
        </div>
        {add && <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">{add}</div>}
      </PageHeader>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4" data-testid="class-figures">
        {figures.map(([key, value, text]) => (
          <Card key={key} className="gap-1 px-4">
            <dt className="text-muted-foreground">{text}</dt>
            <dd className="text-2xl font-semibold tabular-nums" data-testid={`class-${key}`}>
              {value}
            </dd>
          </Card>
        ))}
      </dl>
      <ListCard testId="class-list">
        {/* A plain GET form: works before hydration. */}
        <form role="search" action={`/${locale}${href}`} method="get" className="flex gap-2 p-4">
          <Input
            name="q"
            type="search"
            dir="auto"
            autoComplete="off"
            maxLength={100}
            defaultValue={q}
            aria-label={t('class.search')}
            placeholder={t('class.search')}
            data-testid="class-search"
          />
          <Button type="submit" variant="outline" data-testid="class-search-submit">
            <SearchIcon data-icon="inline-start" aria-hidden />
            <span className="max-sm:sr-only">{t('class.searchSubmit')}</span>
          </Button>
        </form>
        <div className="border-t">
          {!data ? (
            <div className="p-4">
              <Notice tone="destructive" role="alert" testId="class-error">
                {t('loadError')}
              </Notice>
            </div>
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
                            className="font-medium underline-offset-4 hover:underline"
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
                          <PhoneText phone={s.primaryGuardianPhone} link />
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
              <div className="border-t px-4 py-3">
                <ListPager page={data.page} hrefFor={(n) => pageHref(href, { q }, n)} />
              </div>
            </>
          )}
        </div>
      </ListCard>
    </div>
  );
}
