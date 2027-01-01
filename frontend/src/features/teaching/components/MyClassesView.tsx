import { BookOpenIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';
import { Notice } from '@/components/Notice';
import { PageTitle } from '@/components/PageTitle';
import { pageTitleClass } from '@/components/page-title-class';
import { ClassName } from '@/features/enrollment/components/bits';
import { LevelDisc } from '@/features/enrollment/components/LevelDisc';
import { label } from '@/features/setup/catalog-label';
import { establishmentName } from '@/features/students/names';
import { subjectName } from '@/features/subjects/names';
import type { SubjectNames } from '@/features/subjects/types';
import { Link } from '@/i18n/navigation';
import type { MyClasses, MyClassSummary } from '../types';
import { RetryButton } from './RetryButton';

/** "Mes classes" (F-111 AC-12): one card per class, by school when there are several. */
export function MyClassesView({
  data,
  onHome = false,
}: {
  /** `null`: failed to load. */
  data: MyClasses | null;
  /** Under the chalkboard, whose greeting is the title of the page. */
  onHome?: boolean;
}) {
  const t = useTranslations('teaching');
  const locale = useLocale();
  const years = [...new Set(data?.schools.map((s) => s.academicYearLabel))];
  const SchoolHeading = onHome ? 'h3' : 'h2';
  return (
    <div className="flex flex-col gap-5" data-testid="my-classes">
      <div className="flex items-end justify-between gap-3">
        {onHome ? (
          <h2 className={pageTitleClass}>{t('mine.title')}</h2>
        ) : (
          <PageTitle>{t('mine.title')}</PageTitle>
        )}
        {years.length === 1 && <Year value={years[0]} />}
      </div>
      {!data ? (
        <Notice tone="destructive" role="alert" testId="my-classes-error" action={<RetryButton />}>
          {t('mine.loadError')}
        </Notice>
      ) : data.schools.length === 0 ? (
        <EmptyState
          icon={BookOpenIcon}
          title={t('mine.empty')}
          description={t('mine.emptyHelp')}
          testId="my-classes-empty"
          className="border"
        />
      ) : (
        data.schools.map((school) => (
          <section key={school.establishment.id} className="flex flex-col gap-2.5">
            {data.severalSchools && (
              <div className="flex items-baseline justify-between gap-3">
                <SchoolHeading className="font-heading text-lg leading-snug font-semibold">
                  <bdi>{establishmentName(school.establishment, locale)}</bdi>
                </SchoolHeading>
                {years.length > 1 && <Year value={school.academicYearLabel} />}
              </div>
            )}
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {school.classes.map((c) => (
                <ClassCard key={c.schoolClassId} schoolClass={c} />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

/** What the teacher gives in the class (F-201 AC-20). */
export function MySubjects({ subjects }: { subjects?: readonly SubjectNames[] }) {
  const tMine = useTranslations('subjects.mine');
  const locale = useLocale();
  return subjects?.length ? (
    <span className="font-medium text-link" data-testid="my-subjects">
      {subjects.map((s) => subjectName(s, locale)).join(tMine('separator'))}
    </span>
  ) : (
    <span className="font-medium text-warning" data-testid="my-subjects">
      {tMine('toSay')}
    </span>
  );
}

function Year({ value }: { value: string }) {
  return (
    <bdi dir="ltr" className="shrink-0 pb-1 text-muted-foreground">
      {value}
    </bdi>
  );
}

function ClassCard({ schoolClass }: { schoolClass: MyClassSummary }) {
  const t = useTranslations('teaching');
  const locale = useLocale();
  const { level } = schoolClass;
  return (
    <li>
      {/* No prefetch: each opening of a class is written in the audit log. */}
      <Link
        href={`/my-classes/${schoolClass.schoolClassId}`}
        prefetch={false}
        className="flex min-h-19 items-center gap-3.5 rounded-xl border bg-card px-4 py-3.5 outline-none hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        data-testid="my-class-card"
      >
        <LevelDisc level={level.shortCode} className="size-12 text-[0.9375rem]">
          {level.shortCode}
        </LevelDisc>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline justify-between gap-3">
            <ClassName
              name={schoolClass.name}
              className="min-w-0 font-heading text-xl leading-snug font-semibold break-words"
            />
            <span className="shrink-0 font-medium">
              {t('pupilCount', { n: schoolClass.pupilCount })}
            </span>
          </span>
          <span className="text-muted-foreground">{label(level, locale)}</span>
          <MySubjects subjects={schoolClass.subjects} />
        </span>
        <ChevronRightIcon aria-hidden className="size-4.5 shrink-0 rtl:hidden" />
        <ChevronLeftIcon aria-hidden className="size-4.5 shrink-0 ltr:hidden" />
      </Link>
    </li>
  );
}
