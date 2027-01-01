import { ChevronLeftIcon, ChevronRightIcon, UsersIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';
import { Notice } from '@/components/Notice';
import { PageTitle } from '@/components/PageTitle';
import { ClassName } from '@/features/enrollment/components/bits';
import { LevelDisc } from '@/features/enrollment/components/LevelDisc';
import { label } from '@/features/setup/catalog-label';
import { MatriculeText } from '@/features/students/components/bits';
import { type DisplayName, displayName, otherName, scriptAttrs } from '@/features/students/names';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { sortPupils } from '../pupils';
import type { MyClass, MyPupil } from '../types';
import { MySubjects } from './MyClassesView';
import { RetryButton } from './RetryButton';

/** One class of a teacher (F-111 AC-13): its pupils, with names, matricule and girl or boy. */
export function MyClassView({
  schoolClass,
  pupils,
  backHref,
}: {
  /** What is known of the class; `null` when nothing could be loaded. */
  schoolClass: Pick<MyClass, 'name' | 'level' | 'subjects'> | null;
  /** `null`: failed to load. */
  pupils: readonly MyPupil[] | null;
  backHref: string;
}) {
  const t = useTranslations('teaching');
  const locale = useLocale();
  return (
    <div className="flex max-w-3xl flex-col gap-5" data-testid="my-class">
      <Link
        href={backHref}
        className="-my-1 inline-flex min-h-11 items-center gap-1 self-start font-medium text-link"
        data-testid="my-class-back"
      >
        <ChevronLeftIcon aria-hidden className="size-4.5 rtl:hidden" />
        <ChevronRightIcon aria-hidden className="size-4.5 ltr:hidden" />
        {t('mine.title')}
      </Link>
      {schoolClass ? (
        <div className="flex items-center gap-3.5">
          <LevelDisc level={schoolClass.level.shortCode} large>
            {schoolClass.level.shortCode}
          </LevelDisc>
          <div className="flex min-w-0 flex-col gap-1">
            <PageTitle testId="my-class-title" className="break-words">
              <ClassName name={schoolClass.name} />
            </PageTitle>
            <span className="text-muted-foreground">{label(schoolClass.level, locale)}</span>
            <MySubjects subjects={schoolClass.subjects} />
          </div>
        </div>
      ) : (
        <PageTitle className="sr-only">{t('class.one')}</PageTitle>
      )}
      {!pupils ? (
        <Notice tone="destructive" role="alert" testId="my-class-error" action={<RetryButton />}>
          {t('class.loadError')}
        </Notice>
      ) : pupils.length === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title={t('class.empty')}
          description={t('class.emptyHelp')}
          testId="my-class-empty"
          className="border"
        />
      ) : (
        <>
          <Counts pupils={pupils} />
          <ol
            className="divide-y overflow-hidden rounded-xl border bg-card"
            data-testid="my-class-list"
          >
            {sortPupils(pupils, locale).map((pupil, i) => (
              <Pupil key={pupil.matricule} pupil={pupil} rank={i + 1} />
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

function Counts({ pupils }: { pupils: readonly MyPupil[] }) {
  const t = useTranslations('teaching');
  const girls = pupils.filter((p) => p.gender === 'FEMALE').length;
  const boys = pupils.filter((p) => p.gender === 'MALE').length;
  const unknown = pupils.length - girls - boys;
  const figures: Array<['pupils' | 'girls' | 'boys' | 'unknown', number]> = [
    ['pupils', pupils.length],
    ['girls', girls],
    ['boys', boys],
  ];
  if (unknown > 0) figures.push(['unknown', unknown]);
  return (
    <dl className="flex gap-3">
      {figures.map(([key, n]) => (
        <div
          key={key}
          className="flex min-w-0 flex-1 flex-col-reverse justify-end sm:max-w-36"
          data-testid={`my-class-${key}`}
        >
          <dt className="text-muted-foreground">{t(`class.${key}`, { n })}</dt>
          <dd className="font-heading text-[1.375rem] leading-snug font-semibold tabular-nums">
            {n}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Pupil({ pupil, rank }: { pupil: MyPupil; rank: number }) {
  const t = useTranslations('teaching');
  const tGender = useTranslations('enrollment.gender');
  const locale = useLocale();
  const other = otherName(pupil.names, locale);
  return (
    <li className="flex min-h-16 items-center gap-3 px-4 py-2.5" data-testid="my-pupil">
      <span aria-hidden className="w-6 shrink-0 text-muted-foreground tabular-nums">
        {rank}
      </span>
      <span className="flex min-w-0 flex-1 flex-col items-start">
        <Name name={displayName(pupil.names, locale)} className="text-base font-medium" />
        {other && <Name name={other} className="text-muted-foreground" />}
      </span>
      <span className="flex shrink-0 flex-col items-end text-muted-foreground">
        {pupil.gender ? (
          <span>{tGender(pupil.gender)}</span>
        ) : (
          <span>
            <span aria-hidden>—</span>
            <span className="sr-only">{t('class.genderMissing')}</span>
          </span>
        )}
        <MatriculeText value={pupil.matricule} />
      </span>
    </li>
  );
}

/** A long name goes to the next line, and stays at the start of the line in both languages. */
function Name({ name, className }: { name: DisplayName; className: string }) {
  return (
    <bdi {...scriptAttrs(name.script)} className={cn('max-w-full break-words', className)}>
      {name.text}
    </bdi>
  );
}
