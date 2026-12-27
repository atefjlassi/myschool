import { PlusIcon, SearchIcon, UsersIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { pageTitleClass } from '@/components/page-title-class';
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
import { EnrollmentText } from '@/features/enrollment/components/bits';
import { Card, GapBadges, MatriculeText, PersonName } from '@/features/students/components/bits';
import { ClickableRow } from '@/features/students/components/ClickableRow';
import { establishmentName } from '@/features/students/names';
import { Link } from '@/i18n/navigation';
import { formatDay, formatWeekday, todayInTunis } from '@/lib/dates';
import type { FeeTodo } from '@/features/fees/types';
import type { HomeData } from './data';
import { FeeTodoCards } from './FeeTodoCards';

const linkClass = 'text-sm font-medium text-brand-600 hover:underline dark:text-brand-400';

/**
 * Home of the school staff (docs/design/ui-redesign, F-102 AC-37): new registration, student search,
 * five figures, latest registrations and files to complete. Presentational: the page loads.
 */
export function HomeDashboard({
  name,
  data,
  setup = null,
  fees = null,
  canWrite,
  awaitingSetup = false,
  showEstablishment,
  today = todayInTunis(),
}: {
  name: string;
  data: HomeData;
  /** Card shown while the setup is unfinished. */
  setup?: ReactNode;
  /** Fee plans to activate and fees to verify, for OWNER and DIRECTOR (F-104). */
  fees?: FeeTodo | null;
  canWrite: boolean;
  /** No establishment yet: a secretary has no `setup` card, but is told the same. */
  awaitingSetup?: boolean;
  showEstablishment: boolean;
  today?: string;
}) {
  const t = useTranslations('home');
  const locale = useLocale();
  const { counts, latest, incomplete } = data;
  const empty = counts?.all === 0;
  const failed = !counts || !latest || !incomplete || data.familyCount === null;
  return (
    <div className="flex flex-col gap-5" data-testid="home-dashboard">
      <div className="flex flex-wrap items-center justify-between gap-3 page-banner">
        <div>
          <h1 data-testid="home-welcome" className={pageTitleClass}>
            {t('welcome', { name })}
          </h1>
          <p
            className="text-sm text-gray-600 first-letter:uppercase dark:text-gray-400"
            data-testid="home-date"
          >
            {data.academicYearLabel
              ? t('dateAndYear', {
                  date: formatWeekday(today, locale),
                  year: data.academicYearLabel,
                })
              : formatWeekday(today, locale)}
          </p>
        </div>
        {canWrite && (
          <Link
            href="/students/new"
            className={buttonVariants({ className: 'h-11 w-full sm:w-auto' })}
            data-testid="home-new"
          >
            <PlusIcon />
            {t('new')}
          </Link>
        )}
      </div>

      {setup}
      {fees && <FeeTodoCards todo={fees} showEstablishment={showEstablishment} />}

      {failed && (
        <p
          role="alert"
          data-testid="home-error"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400"
        >
          {t('loadError')}
        </p>
      )}

      {empty ? (
        <div
          data-testid="home-empty"
          className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-gray-300 p-8 text-center dark:border-gray-700"
        >
          <UsersIcon aria-hidden className="size-8 text-gray-400" />
          <h2 className="font-semibold text-gray-800 dark:text-white/90">{t('emptyTitle')}</h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {canWrite
              ? t('emptyBody')
              : setup || awaitingSetup
                ? t('emptySetup')
                : t('emptyReadOnly')}
          </p>
        </div>
      ) : (
        <>
          {/* A plain GET form: works before hydration and lands on the student list. */}
          <form
            role="search"
            action={`/${locale}/students`}
            method="get"
            className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-theme-xs sm:p-5 dark:border-gray-800 dark:bg-white/3"
          >
            <label
              htmlFor="home-search"
              className="text-base font-semibold text-gray-800 dark:text-white/90"
            >
              {t('searchLabel')}
            </label>
            {/* The search looks at every status: the result may be an archived student. */}
            <input type="hidden" name="status" value="ALL" />
            <div className="flex flex-wrap gap-2.5">
              <Input
                id="home-search"
                name="q"
                type="search"
                dir="auto"
                autoComplete="off"
                required
                minLength={2}
                maxLength={100}
                placeholder={t('searchPlaceholder')}
                className="min-w-0 flex-[1_1_220px]"
                data-testid="home-search"
              />
              <button
                type="submit"
                className={buttonVariants({ variant: 'outline', className: 'h-11' })}
                data-testid="home-search-submit"
              >
                <SearchIcon aria-hidden />
                {t('searchSubmit')}
              </button>
            </div>
          </form>

          <ul className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-5">
            <Figure
              testId="students"
              value={counts?.active}
              label={t('students')}
              href="/students"
              link={t('studentsLink')}
            />
            <Figure
              testId="families"
              value={data.familyCount}
              label={t('families')}
              href="/families"
              link={t('familiesLink')}
            />
            <Figure
              testId="classes"
              value={data.classCount}
              label={t('classes')}
              href="/classes"
              link={t('classesLink')}
            />
            <Figure
              testId="incomplete"
              value={counts?.incomplete}
              label={t('incomplete')}
              href={counts?.incomplete ? '/students?status=INCOMPLETE' : undefined}
              link={t('incompleteLink')}
              attention
            />
            <Figure
              testId="without-class"
              value={counts?.withoutClass}
              label={t('withoutClass')}
              href={counts?.withoutClass ? '/classes' : undefined}
              link={canWrite ? t('withoutClassLink') : t('withoutClassSee')}
              attention
            />
          </ul>

          <div className="grid items-start gap-5 xl:grid-cols-[2fr_1fr]">
            {latest && latest.length > 0 && (
              <Card
                testId="home-latest"
                title={t('latest')}
                actions={
                  <Link href="/students" className={linkClass}>
                    {t('latestAll')}
                  </Link>
                }
              >
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('colStudent')}</TableHead>
                      <TableHead className="hidden sm:table-cell">{t('colClass')}</TableHead>
                      <TableHead className="hidden sm:table-cell">{t('colMatricule')}</TableHead>
                      {showEstablishment && (
                        <TableHead className="hidden md:table-cell">
                          {t('colEstablishment')}
                        </TableHead>
                      )}
                      <TableHead>{t('colRegistered')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {latest.map((s) => (
                      <ClickableRow key={s.id} href={`/students/${s.id}`} testId="home-latest-row">
                        <TableCell>
                          <Link
                            href={`/students/${s.id}`}
                            prefetch={false}
                            className="font-medium text-gray-800 hover:text-brand-600 dark:text-white/90"
                          >
                            <PersonName names={s} context="table" />
                          </Link>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <EnrollmentText enrollment={s.currentEnrollment} />
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <MatriculeText value={s.matricule} />
                        </TableCell>
                        {showEstablishment && (
                          <TableCell className="hidden md:table-cell">
                            {establishmentName(s.establishment, locale)}
                          </TableCell>
                        )}
                        <TableCell className="whitespace-nowrap">
                          <bdi dir="ltr" className="tabular-nums">
                            {formatDay(s.createdAt)}
                          </bdi>
                        </TableCell>
                      </ClickableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}
            {incomplete && (
              <Card testId="home-incomplete" title={t('todo')}>
                {incomplete.length === 0 ? (
                  <p className="text-sm text-gray-600 dark:text-gray-400">{t('todoNone')}</p>
                ) : (
                  <>
                    <p className="-mt-2 text-sm text-gray-600 dark:text-gray-400">
                      {t('todoHelp')}
                    </p>
                    <ul className="flex flex-col gap-3">
                      {incomplete.map((s) => (
                        <li key={s.id} data-testid="home-incomplete-row">
                          <Link
                            href={`/students/${s.id}`}
                            prefetch={false}
                            className="text-sm font-medium text-gray-800 hover:text-brand-600 dark:text-white/90"
                          >
                            <PersonName names={s} context="table" />
                          </Link>
                          <GapBadges gaps={s.documentGaps} />
                        </li>
                      ))}
                    </ul>
                    {counts && (
                      <Link href="/students?status=INCOMPLETE" className={linkClass}>
                        {t('todoAll', { count: counts.incomplete })}
                      </Link>
                    )}
                  </>
                )}
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Figure({
  testId,
  value,
  label,
  href,
  link,
  attention = false,
}: {
  testId: string;
  /** `null` / `undefined`: not loaded. */
  value: number | null | undefined;
  label: string;
  href?: string;
  link: string;
  attention?: boolean;
}) {
  return (
    <li className="flex flex-col rounded-2xl border border-gray-200 bg-white px-5 py-4 shadow-theme-xs dark:border-gray-800 dark:bg-white/3">
      <span
        data-testid={`home-count-${testId}`}
        className={
          attention && value
            ? 'text-3xl leading-10 font-semibold text-amber-800 tabular-nums dark:text-amber-300'
            : 'text-3xl leading-10 font-semibold text-gray-800 tabular-nums dark:text-white/90'
        }
      >
        {value ?? '—'}
      </span>
      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</span>
      {href && (
        <Link href={href} className={`mt-1.5 ${linkClass}`}>
          {link}
        </Link>
      )}
    </li>
  );
}
