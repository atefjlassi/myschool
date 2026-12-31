import { useTranslations } from 'next-intl';
import { Fragment } from 'react';
import { Link } from '@/i18n/navigation';
import type { ClassTeacher } from '../types';

/** Names of the teachers of a class (F-111 AC-10). The id, and so the link, is for owners and directors only. */
export function ClassTeachers({ teachers }: { teachers: readonly ClassTeacher[] }) {
  const t = useTranslations('teaching.teachers');
  return (
    <span data-testid="class-teachers">
      {teachers.length === 0 && t('none')}
      {teachers.map((teacher, i) => {
        const name = <bdi>{teacher.displayName || teacher.email || t('noName')}</bdi>;
        return (
          <Fragment key={teacher.userId ?? i}>
            {i > 0 && t('separator')}
            {teacher.userId ? (
              <Link
                href={`/settings/staff/${teacher.userId}`}
                className="text-link underline-offset-4 hover:underline"
              >
                {name}
              </Link>
            ) : (
              name
            )}
          </Fragment>
        );
      })}
    </span>
  );
}
