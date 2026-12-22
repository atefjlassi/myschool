import { ChevronRightIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { PageTitle } from '@/components/PageTitle';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { label } from '@/features/setup/catalog-label';
import { ClickableRow } from '@/features/students/components/ClickableRow';
import { ListCard } from '@/features/students/components/ListTabs';
import { Link } from '@/i18n/navigation';
import type { addStudentsToClass } from '../actions';
import { totals } from '../places';
import type { ClassOverview, ClassOverviewLevel } from '../types';
import { ClassName, Occupancy, PlacesBadge } from './bits';
import { PlaceStudentsButton } from './PlaceStudentsButton';

export const classHref = (establishmentId: string, yearId: string, classId: string) =>
  `/classes/${establishmentId}/${yearId}/${classId}`;

/**
 * Classes of a school year (F-103 AC-14, docs/design/F-103-enrollment): each level with its classes,
 * their students and places, and the students still without a class. Presentational.
 */
export function ClassesView({
  tenantId,
  establishmentId,
  overview,
  yearStart,
  filters,
  manageHref,
  canWrite,
  addStudents,
}: {
  tenantId: string;
  establishmentId: string | null;
  /** `null`: no school year yet. */
  overview: ClassOverview | null;
  yearStart: string;
  filters?: ReactNode;
  /** Where the caller creates classes (owner, director of the establishment). */
  manageHref: string | null;
  canWrite: boolean;
  addStudents: typeof addStudentsToClass;
}) {
  const t = useTranslations('enrollment');
  const sum = totals(overview?.levels ?? []);
  return (
    <div className="flex flex-col gap-5" data-testid="classes-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <PageTitle testId="classes-title">{t('classes.title')}</PageTitle>
          {overview && (
            <p className="text-sm text-gray-600 dark:text-gray-400" data-testid="classes-totals">
              {[
                t('classes.count', { n: sum.classes }),
                t('studentCount', { n: sum.students }),
                sum.withoutClass > 0 && t('withoutClassCount', { n: sum.withoutClass }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
        {manageHref && (
          <Link
            href={manageHref}
            className="inline-flex min-h-11 items-center text-sm font-medium text-brand-600 hover:underline dark:text-brand-400"
            data-testid="classes-manage"
          >
            {t('classes.manage')}
          </Link>
        )}
      </div>
      {filters}
      {!overview || !establishmentId ? (
        <Empty testId="classes-no-year">{t('classes.noYear')}</Empty>
      ) : overview.levels.length === 0 ? (
        <Empty testId="classes-no-level">{t('classes.noLevel')}</Empty>
      ) : (
        overview.levels.map((level) => (
          <LevelCard
            key={level.level.id}
            level={level}
            hrefFor={(id) => classHref(establishmentId, overview.academicYearId, id)}
            place={
              canWrite &&
              overview.open &&
              level.withoutClassCount > 0 &&
              level.classes.length > 0 && (
                <PlaceStudentsButton
                  tenantId={tenantId}
                  establishmentId={establishmentId}
                  academicYearId={overview.academicYearId}
                  yearStart={yearStart}
                  level={level}
                  action={addStudents}
                />
              )
            }
          />
        ))
      )}
    </div>
  );
}

function Empty({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <p
      data-testid={testId}
      className="rounded-2xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-600 dark:border-gray-700 dark:text-gray-400"
    >
      {children}
    </p>
  );
}

function LevelCard({
  level,
  hrefFor,
  place,
}: {
  level: ClassOverviewLevel;
  hrefFor: (classId: string) => string;
  place: ReactNode;
}) {
  const t = useTranslations('enrollment');
  const locale = useLocale();
  const some = level.classes.some((c) => c.studentCount > 0);
  return (
    <ListCard testId={`level-${level.level.shortCode}`}>
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
          {label(level.level, locale)}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          {level.withoutClassCount > 0 ? (
            <Badge color="warning" size="sm" data-testid="level-without-class">
              {t('withoutClassCount', { n: level.withoutClassCount })}
            </Badge>
          ) : (
            some && (
              <span className="text-sm text-gray-600 dark:text-gray-400">
                {t('classes.allPlaced')}
              </span>
            )
          )}
          {place}
        </div>
      </div>
      {level.classes.length === 0 ? (
        <p className="border-t border-gray-200 px-4 py-4 text-sm text-gray-600 sm:px-5 dark:border-gray-800 dark:text-gray-400">
          {t('classes.none')}
        </p>
      ) : (
        <div className="border-t border-gray-200 dark:border-gray-800">
          <Table>
            <TableHeader className="bg-gray-50 dark:bg-white/3">
              <TableRow>
                <TableHead>{t('fields.class')}</TableHead>
                <TableHead>{t('classes.students')}</TableHead>
                <TableHead>{t('classes.places')}</TableHead>
                <TableHead className="hidden sm:table-cell">
                  <span className="sr-only">{t('classes.open')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {level.classes.map((c) => (
                <ClickableRow key={c.id} href={hrefFor(c.id)} testId="class-row">
                  <TableCell className="w-1/5">
                    <Link
                      href={hrefFor(c.id)}
                      prefetch={false}
                      className="font-medium text-gray-800 hover:text-brand-600 dark:text-white/90"
                      data-testid={`class-link-${c.name}`}
                    >
                      <ClassName name={c.name} />
                    </Link>
                  </TableCell>
                  <TableCell className="sm:w-2/5">
                    <Occupancy schoolClass={c} />
                  </TableCell>
                  <TableCell>
                    <PlacesBadge schoolClass={c} />
                  </TableCell>
                  <TableCell className="hidden w-12 sm:table-cell">
                    <ChevronRightIcon
                      aria-hidden
                      className="ms-auto size-5 text-gray-500 rtl:rotate-180"
                    />
                  </TableCell>
                </ClickableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </ListCard>
  );
}
