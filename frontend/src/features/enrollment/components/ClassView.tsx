import { ArrowLeftIcon, SearchIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { PageTitle } from '@/components/PageTitle';
import { buttonVariants } from '@/components/ui/button';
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
    <div className="flex flex-col gap-5" data-testid="class-page">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1 self-start text-sm text-gray-600 hover:text-brand-600 dark:text-gray-400"
      >
        <ArrowLeftIcon className="size-4 rtl:rotate-180" />
        {t('classes.title')}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <PageTitle testId="class-title">
            <ClassName name={schoolClass.name} />
          </PageTitle>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {label(level, locale)} · {establishment} · <bdi dir="ltr">{yearLabel}</bdi>
          </p>
        </div>
        {add && <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">{add}</div>}
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="class-figures">
        {figures.map(([key, value, text]) => (
          <div
            key={key}
            className="flex flex-col-reverse justify-end rounded-2xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-800 dark:bg-white/3"
          >
            <dt className="text-sm text-gray-600 dark:text-gray-400">{text}</dt>
            <dd
              className="text-2xl font-semibold text-gray-800 tabular-nums dark:text-white/90"
              data-testid={`class-${key}`}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <ListCard testId="class-list">
        {/* A plain GET form: works before hydration. */}
        <form
          role="search"
          action={`/${locale}${href}`}
          method="get"
          className="flex gap-2.5 p-4 sm:p-5"
        >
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
          <button
            type="submit"
            className={buttonVariants({ variant: 'outline', className: 'h-11' })}
            data-testid="class-search-submit"
          >
            <SearchIcon aria-hidden />
            <span className="max-sm:sr-only">{t('class.searchSubmit')}</span>
          </button>
        </form>
        <div className="border-t border-gray-200 dark:border-gray-800">
          {!data ? (
            <p role="alert" className="p-5 text-sm text-red-600" data-testid="class-error">
              {t('loadError')}
            </p>
          ) : data.content.length === 0 ? (
            <p
              className="p-8 text-center text-sm text-gray-600 dark:text-gray-400"
              data-testid="class-empty"
            >
              {q ? t('add.noMatch') : t('class.empty')}
            </p>
          ) : (
            <>
              <Table data-testid="class-table">
                <TableHeader className="bg-gray-50 dark:bg-white/3">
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
                        <TableCell className="align-top">
                          <Link
                            href={`/students/${s.id}`}
                            prefetch={false}
                            className="font-medium text-gray-800 hover:text-brand-600 dark:text-white/90"
                          >
                            <PersonName names={s} withOther context="table" />
                          </Link>
                          <span className="mt-1 block text-sm text-gray-600 md:hidden dark:text-gray-400">
                            {age} · {gender}
                          </span>
                        </TableCell>
                        <TableCell className="hidden align-top whitespace-nowrap md:table-cell">
                          {age}
                        </TableCell>
                        <TableCell className="hidden align-top lg:table-cell">{gender}</TableCell>
                        <TableCell className="hidden align-top sm:table-cell">
                          <MatriculeText value={s.matricule} />
                        </TableCell>
                        <TableCell className="hidden align-top md:table-cell">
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
                          <TableCell className="text-end align-top">
                            <RowChangeClass {...change} student={s} />
                          </TableCell>
                        )}
                      </ClickableRow>
                    );
                  })}
                </TableBody>
              </Table>
              <div className="border-t border-gray-200 px-4 py-3 sm:px-5 dark:border-gray-800">
                <ListPager page={data.page} hrefFor={(n) => pageHref(href, { q }, n)} />
              </div>
            </>
          )}
        </div>
      </ListCard>
    </div>
  );
}
