import { useLocale, useTranslations } from 'next-intl';
import { SectionCard } from '@/components/SectionCard';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { EnrollmentText } from '@/features/enrollment/components/bits';
import { LevelDisc } from '@/features/enrollment/components/LevelDisc';
import { MatriculeText, PersonName } from '@/features/students/components/bits';
import { ClickableRow } from '@/features/students/components/ClickableRow';
import { establishmentName, initials } from '@/features/students/names';
import type { StudentListItem } from '@/features/students/types';
import { Link } from '@/i18n/navigation';
import { formatDay } from '@/lib/dates';

export function LatestRegistrations({
  students,
  showEstablishment,
}: {
  students: StudentListItem[];
  showEstablishment: boolean;
}) {
  const t = useTranslations('home');
  const locale = useLocale();
  return (
    <SectionCard
      testId="home-latest"
      title={t('latest')}
      actions={
        <Link href="/students" className="text-sm font-medium text-link">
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
              <TableHead className="hidden lg:table-cell">{t('colEstablishment')}</TableHead>
            )}
            <TableHead>{t('colRegistered')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {students.map((s) => (
            <ClickableRow key={s.id} href={`/students/${s.id}`} testId="home-latest-row">
              <TableCell>
                <span className="flex items-center gap-3">
                  <LevelDisc level={s.currentEnrollment?.level.shortCode}>
                    {initials(s, locale)}
                  </LevelDisc>
                  <Link
                    href={`/students/${s.id}`}
                    prefetch={false}
                    className="min-w-0 font-medium underline-offset-4 hover:underline"
                  >
                    <PersonName names={s} context="table" />
                  </Link>
                </span>
              </TableCell>
              <TableCell className="hidden sm:table-cell">
                <EnrollmentText enrollment={s.currentEnrollment} />
              </TableCell>
              <TableCell className="hidden sm:table-cell">
                <MatriculeText value={s.matricule} />
              </TableCell>
              {showEstablishment && (
                <TableCell className="hidden lg:table-cell">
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
    </SectionCard>
  );
}
