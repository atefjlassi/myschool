import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { PageTitle } from '@/components/PageTitle';
import { buttonVariants } from '@/components/ui/button';
import { ListCard } from '@/features/students/components/ListTabs';
import { Link } from '@/i18n/navigation';
import type { addStudentsToClass } from '../actions';
import { totals } from '../places';
import type { ClassOverview } from '../types';
import { LevelRow } from './LevelRow';
import { PlaceStudentsButton } from './PlaceStudentsButton';

export const classHref = (establishmentId: string, yearId: string, classId: string) =>
  `/classes/${establishmentId}/${yearId}/${classId}`;

/**
 * Classes of a school year (F-103 AC-14, docs/design/F-103-enrollment): a row per level
 * with its classes, their students and places, and the students still without a class. Presentational.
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
    <div className="flex flex-col gap-6" data-testid="classes-page">
      <PageHeader>
        <div className="flex flex-col gap-1">
          <PageTitle testId="classes-title">{t('classes.title')}</PageTitle>
          {overview && (
            <p className="text-sm text-muted-foreground" data-testid="classes-totals">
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
        <div className="flex flex-wrap items-end gap-3 max-sm:w-full max-sm:flex-col max-sm:items-stretch">
          {filters}
          {manageHref && (
            <Link
              href={manageHref}
              className={buttonVariants({ variant: 'outline' })}
              data-testid="classes-manage"
            >
              {t('classes.manage')}
            </Link>
          )}
        </div>
      </PageHeader>
      {!overview || !establishmentId ? (
        <EmptyState testId="classes-no-year" className="border" title={t('classes.noYear')} />
      ) : overview.levels.length === 0 ? (
        <EmptyState testId="classes-no-level" className="border" title={t('classes.noLevel')} />
      ) : (
        <ListCard>
          <ul className="divide-y">
            {overview.levels.map((level) => (
              <LevelRow
                key={level.level.id}
                level={level}
                hrefFor={(id) => classHref(establishmentId, overview.academicYearId, id)}
                place={
                  canWrite &&
                  overview.open &&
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
            ))}
          </ul>
        </ListCard>
      )}
    </div>
  );
}
