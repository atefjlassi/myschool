import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';
import { Notice } from '@/components/Notice';
import { TableFrame } from '@/components/TableFrame';
import { buttonVariants } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { showCoefficient } from '@/features/subjects/coefficient';
import { SubjectName } from '@/features/subjects/components/bits';
import { Link } from '@/i18n/navigation';
import type { ClassTeacherList } from '../types';
import { ClassTeachers } from './ClassTeachers';
import { RetryButton } from './RetryButton';

/** Who teaches what in a class (F-201 AC-19). Names only for the office; the links are for owners and directors. */
export function ClassSubjects({
  data,
  levelHref,
}: {
  /** `null`: failed to load. */
  data: ClassTeacherList | null;
  /** The page of the subjects of the level, for who may open it. */
  levelHref: string | null;
}) {
  const t = useTranslations('subjects');
  if (!data) {
    return (
      <Notice
        tone="destructive"
        role="alert"
        testId="class-subjects-error"
        action={<RetryButton />}
      >
        {t('ofClass.loadError')}
      </Notice>
    );
  }
  const subjects = data.subjects ?? [];
  const without = subjects.filter((s) => s.teachers.length === 0).length;
  const toSay = data.content.filter((teacher) => !teacher.hasSubject);
  const teachersToSay = toSay.length > 0 && (
    <p data-testid="class-teachers-to-say">
      <span className="text-muted-foreground">{t('ofClass.toSay')}</span>{' '}
      <ClassTeachers teachers={toSay} />
    </p>
  );
  if (subjects.length === 0) {
    return (
      <div className="flex flex-col gap-5" data-testid="class-subjects">
        <EmptyState
          testId="class-subjects-empty"
          title={t('ofClass.empty')}
          action={
            levelHref && (
              <Link href={levelHref} className={buttonVariants({ variant: 'outline' })}>
                {t('teacher.openLevel')}
              </Link>
            )
          }
        />
        {teachersToSay}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5" data-testid="class-subjects">
      {without > 0 && (
        <p>
          <strong className="font-semibold">{t('ofClass.without', { n: without })}</strong>
          {levelHref && (
            <>
              {' '}
              <span className="text-muted-foreground">{t('ofClass.how')}</span>{' '}
              <Link
                href="/settings/staff"
                className="text-link underline underline-offset-4"
                data-testid="class-subjects-staff"
              >
                {t('ofClass.staff')}
              </Link>
            </>
          )}
        </p>
      )}
      {teachersToSay}
      <TableFrame>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('table.subject')}</TableHead>
              <TableHead>{t('table.coefficient')}</TableHead>
              <TableHead>{t('ofClass.teachers')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {subjects.map((s) => (
              <TableRow key={s.levelSubjectId} data-testid="class-subject">
                <TableCell>
                  <SubjectName names={s.names} />
                </TableCell>
                <TableCell>
                  {!s.counted ? (
                    <span className="text-muted-foreground">{t('table.notCounted')}</span>
                  ) : s.coefficient ? (
                    <bdi dir="ltr" className="tabular-nums">
                      {showCoefficient(s.coefficient)}
                    </bdi>
                  ) : (
                    <span className="text-muted-foreground">{t('table.missing')}</span>
                  )}
                </TableCell>
                <TableCell>
                  {s.teachers.length > 0 ? (
                    <ClassTeachers teachers={s.teachers} />
                  ) : (
                    <span className="text-muted-foreground">{t('ofClass.none')}</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableFrame>
    </div>
  );
}
